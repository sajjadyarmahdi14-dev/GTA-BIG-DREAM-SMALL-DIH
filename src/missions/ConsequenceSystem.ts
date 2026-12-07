import type {
  CharacterRelationshipDelta,
  CharacterRelationshipState,
  CharacterStance,
  RelationshipDeltaMap,
  SpecialCharacterId,
} from '../npcs/NPCTypes.ts';
import type {
  CampaignEndingId,
  MissionDialogueLine,
  StoryConditionSpec,
} from './MissionTypes.ts';

export const SPECIAL_CHARACTER_IDS: readonly SpecialCharacterId[] = ['amir', 'mersad', 'sajjad'];

export const CHARACTER_DISPLAY_NAMES: Record<SpecialCharacterId, string> = {
  amir: 'Amir',
  mersad: 'Mersad',
  sajjad: 'Sajjad',
};

export interface NarrativeSaveSlice {
  storyFlags: Readonly<Record<string, string>>;
  completedMissions: readonly string[];
  relationships: Readonly<Record<SpecialCharacterId, CharacterRelationshipState>>;
  missionBranchOutcomes?: Readonly<Record<string, string>>;
}

export function clampRelValue(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function deriveCharacterStance(
  character: SpecialCharacterId,
  rel: Pick<CharacterRelationshipState, 'trust' | 'respect' | 'tension'>,
): CharacterStance {
  if (character === 'amir') {
    if ((rel.tension >= 4 && rel.trust <= 0) || rel.trust <= -3) return 'estranged';
    if (rel.tension >= 5 || (rel.tension >= 3 && rel.trust < 3) || rel.trust <= -1) return 'strained';
    if (rel.trust >= 3 && rel.respect >= 2 && rel.tension <= 2) return 'loyal_partner';
    if (rel.trust >= 1 || rel.respect >= 2) return 'allied';
    return 'guarded';
  }
  if (character === 'mersad') {
    if ((rel.tension >= 3 && rel.trust <= -1) || rel.trust <= -3) return 'estranged';
    if (rel.tension >= 4 || (rel.tension >= 3 && rel.trust < 3) || rel.trust <= -1) return 'strained';
    if (rel.trust >= 3 && rel.tension <= 2) return 'loyal_partner';
    if (rel.trust >= 1) return 'allied';
    return 'guarded';
  }
  // Sajjad: values gym grit & respect alongside backing Marco's gym; thick-skinned until betrayed
  if ((rel.tension >= 4 && rel.respect <= 0) || rel.trust <= -3) return 'estranged';
  if (rel.tension >= 5 || (rel.tension >= 3 && rel.trust < 3) || rel.trust <= -1) return 'strained';
  if (rel.respect >= 3 && rel.trust >= 2 && rel.tension <= 2) return 'loyal_partner';
  if (rel.respect >= 2 || rel.trust >= 1) return 'allied';
  return 'guarded';
}

export function createDefaultRelationship(
  character: SpecialCharacterId,
): CharacterRelationshipState {
  const base: CharacterRelationshipState = {
    trust: 0,
    respect: 0,
    tension: 0,
    stance: 'guarded',
    lastReason: 'Initial street acquaintance',
  };
  base.stance = deriveCharacterStance(character, base);
  return base;
}

export function createDefaultRelationships(): Record<
  SpecialCharacterId,
  CharacterRelationshipState
> {
  return {
    amir: createDefaultRelationship('amir'),
    mersad: createDefaultRelationship('mersad'),
    sajjad: createDefaultRelationship('sajjad'),
  };
}

export function applyRelationshipDelta(
  relationships: Record<SpecialCharacterId, CharacterRelationshipState>,
  deltas: RelationshipDeltaMap,
): Array<{
  character: SpecialCharacterId;
  prevStance: CharacterStance;
  nextStance: CharacterStance;
}> {
  const changes: Array<{
    character: SpecialCharacterId;
    prevStance: CharacterStance;
    nextStance: CharacterStance;
  }> = [];

  for (const charId of SPECIAL_CHARACTER_IDS) {
    const d: CharacterRelationshipDelta | undefined = deltas[charId];
    if (!d) continue;
    const cur = relationships[charId] ?? createDefaultRelationship(charId);
    const prevStance = cur.stance;
    const next: CharacterRelationshipState = {
      trust: clampRelValue(cur.trust + (d.trust ?? 0), -5, 5),
      respect: clampRelValue(cur.respect + (d.respect ?? 0), -5, 5),
      tension: clampRelValue(cur.tension + (d.tension ?? 0), 0, 5),
      stance: cur.stance,
      lastReason: d.reason ?? cur.lastReason,
    };
    next.stance = deriveCharacterStance(charId, next);
    relationships[charId] = next;
    changes.push({ character: charId, prevStance, nextStance: next.stance });
  }

  return changes;
}

export function formatStanceLabel(stance: CharacterStance): string {
  switch (stance) {
    case 'loyal_partner':
      return 'Loyal Partner';
    case 'allied':
      return 'Allied';
    case 'guarded':
      return 'Guarded';
    case 'strained':
      return 'Strained';
    case 'estranged':
      return 'Estranged';
  }
}

export function evaluateStoryCondition(
  cond: StoryConditionSpec | undefined,
  state: NarrativeSaveSlice,
): boolean {
  if (!cond) return true;

  if (cond.allOf) {
    for (const sub of cond.allOf) {
      if (!evaluateStoryCondition(sub, state)) return false;
    }
  }
  if (cond.anyOf) {
    let anyPass = false;
    for (const sub of cond.anyOf) {
      if (evaluateStoryCondition(sub, state)) {
        anyPass = true;
        break;
      }
    }
    if (!anyPass) return false;
  }

  if (cond.flagKey !== undefined) {
    const val = state.storyFlags[cond.flagKey];
    if (cond.flagEquals !== undefined && val !== cond.flagEquals) return false;
    if (cond.flagNotEquals !== undefined && val === cond.flagNotEquals) return false;
  }

  if (cond.missionCompleted && !state.completedMissions.includes(cond.missionCompleted)) {
    return false;
  }
  if (cond.missionNotCompleted && state.completedMissions.includes(cond.missionNotCompleted)) {
    return false;
  }

  if (cond.minTrust) {
    const rel = state.relationships[cond.minTrust.character];
    if (!rel || rel.trust < cond.minTrust.value) return false;
  }
  if (cond.maxTrust) {
    const rel = state.relationships[cond.maxTrust.character];
    if (!rel || rel.trust > cond.maxTrust.value) return false;
  }
  if (cond.minRespect) {
    const rel = state.relationships[cond.minRespect.character];
    if (!rel || rel.respect < cond.minRespect.value) return false;
  }
  if (cond.minTension) {
    const rel = state.relationships[cond.minTension.character];
    if (!rel || rel.tension < cond.minTension.value) return false;
  }
  if (cond.maxTension) {
    const rel = state.relationships[cond.maxTension.character];
    if (!rel || rel.tension > cond.maxTension.value) return false;
  }
  if (cond.stanceIs) {
    const rel = state.relationships[cond.stanceIs.character];
    if (!rel || rel.stance !== cond.stanceIs.stance) return false;
  }
  if (cond.stanceNot) {
    const rel = state.relationships[cond.stanceNot.character];
    if (rel && rel.stance === cond.stanceNot.stance) return false;
  }

  return true;
}

export interface DelayedConsequenceDef {
  id: string;
  triggerPoint: 'mission_start' | 'stage_start';
  targetId: string;
  condition: StoryConditionSpec;
  toastTitle: string;
  toastText: string;
  relationshipAdjust?: RelationshipDeltaMap;
  dialogueLines?: MissionDialogueLine[];
}

export const DELAYED_CONSEQUENCES: readonly DelayedConsequenceDef[] = [
  {
    id: 'dcon_amir_skim_m2',
    triggerPoint: 'mission_start',
    targetId: 'm2_loose_ends',
    condition: { flagKey: 'm1_parcel_cut', flagEquals: 'skim_envelope' },
    toastTitle: 'CONSEQUENCE • AMIR REMEMBERS',
    toastText: 'Amir noticed the torn burner seal from Commerce Corner — trust is strained.',
    dialogueLines: [
      {
        speaker: 'Amir',
        role: '2006 Street Operator',
        npcId: 'special-amir',
        text: 'Hold up before you touch my keys—seal on that Commerce parcel looked lifted yesterday. You are lucky I need that Southport manifest right now, or we would be settling counts first.',
      },
    ],
  },
  {
    id: 'dcon_amir_clean_m2',
    triggerPoint: 'mission_start',
    targetId: 'm2_loose_ends',
    condition: { flagKey: 'm1_parcel_cut', flagEquals: 'deliver_clean' },
    toastTitle: 'CREW TRUST EARNED',
    toastText: 'Amir trusts your word after Commerce Corner and briefs you cleanly.',
  },
  {
    id: 'dcon_mersad_motel_fallout',
    triggerPoint: 'stage_start',
    targetId: 'm2_s4_southport_dock',
    condition: { flagKey: 'm2_mersad_approach', flagEquals: 'press_mersad' },
    toastTitle: 'CONSEQUENCE • SOUTHPORT LOOKOUT',
    toastText: 'Walking past Mersad at Midtown left Victor’s dock lookout un-distracted!',
    dialogueLines: [
      {
        speaker: 'Dock Enforcer',
        role: 'Harborview Lookout',
        text: 'Ey—nobody told us delivery kids were climbing Southport stairs tonight! Step down before I drop you off the curb!',
      },
    ],
  },
  {
    id: 'dcon_mersad_alibi_unlock',
    triggerPoint: 'mission_start',
    targetId: 'm4_afterhours_ledger',
    condition: {
      allOf: [
        { flagKey: 'm3_mersad_verdict', flagEquals: 'covered' },
        { stanceNot: { character: 'mersad', stance: 'estranged' } },
      ],
    },
    toastTitle: 'LOYAL ALLY • NEON ALIBI OPENED',
    toastText: 'Mersad remembered you covered for him — extra Neon Quarter intel unlocked.',
  },
  {
    id: 'dcon_carlos_harbor_ambush',
    triggerPoint: 'stage_start',
    targetId: 'm4_s5_harbor_ledger',
    condition: { flagKey: 'm4_carlos_method', flagEquals: 'shake_down' },
    toastTitle: 'CONSEQUENCE • CARLOS CALLED AHEAD',
    toastText: 'Shaking down Carlos inside Club Mirage put hired muscle at Harborview Auto Lot!',
    dialogueLines: [
      {
        speaker: 'Amir (Pager)',
        role: '2006 Street Operator',
        text: 'Carlos texted Harborview security right after you left Mirage—watch the lot apron, guards are waiting by Rafi’s lockbox!',
      },
    ],
  },
  {
    id: 'dcon_kieran_spite_m10',
    triggerPoint: 'stage_start',
    targetId: 'm10_s3_auto_brawl',
    condition: { flagKey: 'm5_kieran_stance', flagEquals: 'humiliate_publicly' },
    toastTitle: 'CONSEQUENCE • VICTOR ESCALATED',
    toastText: 'Making an example of Kieran brought an armored heavy to Harborview Auto Showroom.',
  },
  {
    id: 'dcon_rafi_deal_m8',
    triggerPoint: 'mission_start',
    targetId: 'm8_southport_manifest',
    condition: { flagKey: 'm6_rafi_deal', flagEquals: 'cut_deal' },
    toastTitle: 'INFORMANT • RAFI HELD HIS WORD',
    toastText: 'Rafi’s Bistro deal cleared half the shift off Southport Construction Yard.',
  },
  {
    id: 'dcon_m7_mersad_estranged',
    triggerPoint: 'mission_start',
    targetId: 'm7_two_doors_down',
    condition: { stanceIs: { character: 'mersad', stance: 'estranged' } },
    toastTitle: 'RELATIONSHIP • MERSAD ESTRANGED',
    toastText: 'After Midtown & Sunbelt, Mersad barely wants you near Oakwood Court.',
    dialogueLines: [
      {
        speaker: 'Mersad',
        role: 'Nightlife Connector',
        npcId: 'special-mersad',
        text: 'Oh—NOW you decide to check my texts?! After leaving me out to dry at the motel AND Sunbelt?! Look, I am pinned by two guys at Oakwood Court—either actually bail me out for real or keep driving!',
      },
    ],
  },
  {
    id: 'dcon_m8_solo_cargo_tension',
    triggerPoint: 'mission_start',
    targetId: 'm9_midnight_shift',
    condition: { flagKey: 'm8_cargo_decision', flagEquals: 'sell_solo' },
    toastTitle: 'CONSEQUENCE • CREW TENSION',
    toastText: 'Fencing Southport cargo solo left Amir & Sajjad short before the Mirage sit-down.',
    dialogueLines: [
      {
        speaker: 'Amir (Pager)',
        role: '2006 Street Operator',
        text: 'Word travels fast between Emerald Park and Iron Temple, partner. Everybody noticed you pocketed that freight cargo solo. Still—meet outside Jelly Mart, because Victor just summoned us to Mirage.',
      },
    ],
  },
  {
    id: 'dcon_victor_bribe_sajjad_confront',
    triggerPoint: 'mission_start',
    targetId: 'm10_concrete_and_iron',
    condition: { flagKey: 'm9_victor_offer', flagEquals: 'stall_with_bribe' },
    toastTitle: 'CONSEQUENCE • SAJJAD HEARD ABOUT MIRAGE',
    toastText: 'Iron Temple heard you took Victor’s cash at Club Mirage — Sajjad is heated.',
    dialogueLines: [
      {
        speaker: 'Sajjad',
        role: 'Iron Temple Heavyweight',
        npcId: 'special-sajjad',
        text: 'Whoa—stop walking! Rico at Mirage told Coach Marco you actually pocketed Victor’s envelope across that booth table?! Only reason I am letting you near my bumper right now is because Victor’s eviction trucks are already outside Jelly Mall!',
      },
    ],
  },
  {
    id: 'dcon_spire_sajjad_edge',
    triggerPoint: 'stage_start',
    targetId: 'm12_s2_defeat_victor',
    condition: {
      allOf: [
        { stanceIs: { character: 'sajjad', stance: 'loyal_partner' } },
        { flagKey: 'm6_rafi_deal', flagEquals: 'cut_deal' },
      ],
    },
    toastTitle: 'LOYAL CREW • FLANK DISRUPTED',
    toastText: 'Loyal Sajjad & Rafi’s intel rattle Victor’s security before the Spire brawl.',
  },
  {
    id: 'dcon_spire_fractured_crew',
    triggerPoint: 'stage_start',
    targetId: 'm12_s2_defeat_victor',
    condition: {
      anyOf: [
        { stanceIs: { character: 'amir', stance: 'estranged' } },
        { stanceIs: { character: 'sajjad', stance: 'estranged' } },
        { stanceIs: { character: 'mersad', stance: 'estranged' } },
      ],
    },
    toastTitle: 'CONSEQUENCE • DIVIDED CREW',
    toastText: 'Years of burned trust follow you onto Financial Spire Plaza.',
  },
];

export interface CampaignEndingEvaluation {
  endingId: CampaignEndingId;
  title: string;
  subtitle: string;
  trackerLabel: string;
  summaryLine: string;
  finalDialogue: MissionDialogueLine[];
}

export function evaluateCampaignEnding(
  state: NarrativeSaveSlice,
  finalChoiceValue: string,
): CampaignEndingEvaluation {
  const { amir, mersad, sajjad } = state.relationships;
  const rels = [amir, mersad, sajjad];
  const estrangedCount = rels.filter((r) => r.stance === 'estranged').length;
  const strainedCount = rels.filter(
    (r) => r.stance === 'strained' || r.stance === 'estranged',
  ).length;
  const loyalCount = rels.filter(
    (r) => r.stance === 'allied' || r.stance === 'loyal_partner',
  ).length;

  const f = state.storyFlags;
  let greedBetrayalScore = 0;
  let crewLoyaltyScore = 0;

  if (f.m1_parcel_cut === 'skim_envelope') greedBetrayalScore += 1;
  else if (f.m1_parcel_cut === 'deliver_clean') crewLoyaltyScore += 1;

  if (f.m2_mersad_approach === 'press_mersad') greedBetrayalScore += 1;
  else if (f.m2_mersad_approach === 'back_mersad') crewLoyaltyScore += 1;

  if (f.m3_mersad_verdict === 'exposed') greedBetrayalScore += 1;
  else if (f.m3_mersad_verdict === 'covered') crewLoyaltyScore += 1;

  if (f.m4_carlos_method === 'shake_down') greedBetrayalScore += 1;
  else if (f.m4_carlos_method === 'diplomatic_bribe') crewLoyaltyScore += 1;

  if (f.m7_mersad_loyalty === 'lecture_and_bench') greedBetrayalScore += 1;
  else if (f.m7_mersad_loyalty === 'share_safehouse') crewLoyaltyScore += 1;

  if (f.m8_cargo_decision === 'sell_solo') greedBetrayalScore += 2;
  else if (f.m8_cargo_decision === 'fund_the_crew') crewLoyaltyScore += 2;

  if (f.m9_victor_offer === 'stall_with_bribe') greedBetrayalScore += 2;
  else if (f.m9_victor_offer === 'stand_with_sajjad') crewLoyaltyScore += 2;

  if (f.m10_victor_evidence === 'blackmail_victor') greedBetrayalScore += 1;
  else if (f.m10_victor_evidence === 'leak_police') crewLoyaltyScore += 1;

  const isFracturedCrew =
    estrangedCount >= 1 ||
    strainedCount >= 2 ||
    (amir.tension >= 3 && sajjad.tension >= 3) ||
    (greedBetrayalScore >= 5 && crewLoyaltyScore <= 2);

  if (isFracturedCrew) {
    const cleanAttempt = finalChoiceValue === 'clean_slate';
    return {
      endingId: 'burned_bridges',
      title: 'FRACTURED CROWN',
      subtitle: 'Victor Is Gone — Yet Your Crew Walks Away From Oakwood #4B',
      trackerLabel: 'Ending: Fractured Crown • Solo Free Roam',
      summaryLine:
        'Fractured Crown (Burned Bridges): Too many betrayed cuts and strained alliances fractured Amir, Mersad, and Sajjad.',
      finalDialogue: cleanAttempt
        ? [
            {
              speaker: 'Amir',
              role: 'Distanced Partner',
              npcId: 'special-amir',
              text: '*sets half the forged deeds down without smiling* Save the neighborhood-hero toast. Between the skimmed drops, solo cargo deals, and Victor’s envelopes, nobody in this apartment trusts your word anymore.',
            },
            {
              speaker: 'Amir',
              role: 'Distanced Partner',
              npcId: 'special-amir',
              text: 'Mersad stopped picking up calls, and Sajjad locked Iron Temple from the inside. Take your cash, run Jelly City on your own—we are square, and we are done.',
            },
          ]
        : [
            {
              speaker: 'Amir',
              role: 'Distanced Partner',
              npcId: 'special-amir',
              text: '*slides the silver briefcase toward you and grabs his jacket* Congrats—you stepped over Victor and burned half your own block getting here. Pacific leases are yours, partner. Just do not look around for crew next time heat knocks.',
            },
          ],
    };
  }

  if (finalChoiceValue === 'run_the_city' || (loyalCount < 2 && greedBetrayalScore > crewLoyaltyScore)) {
    return {
      endingId: 'street_kings',
      title: 'STREET KINGS',
      subtitle: 'Amir & Your Syndicate Own the Leases From Pacific Lofts to Mirage',
      trackerLabel: 'Ending: Street Kings • All Districts Open',
      summaryLine:
        'Street Kings: United crew loyalty fused with ruthless ambition — your circle inherited Victor’s leases across Jelly City.',
      finalDialogue: [
        {
          speaker: 'Amir',
          role: 'Jelly City Partner',
          npcId: 'special-amir',
          text: '*nods slowly, tossing his lighter* From Sunview bus stop to owning the commercial leases between Pacific Lofts and Mirage—and our whole crew still standing together. Jelly City belongs to us now.',
        },
      ],
    };
  }

  return {
    endingId: 'clean_slate',
    title: 'CLEAN SLATE',
    subtitle: 'Iron Temple, Harborview Bistro & Oakwood Stand Independent',
    trackerLabel: 'Ending: Clean Slate • All Districts Open',
    summaryLine:
      'Clean Slate: Earned loyalty across the block — Marco kept Iron Temple, Tasha kept Harborview Bistro, and the crew stood loyal.',
    finalDialogue: [
      {
        speaker: 'Amir',
        role: 'Jelly City Operator',
        npcId: 'special-amir',
        text: '*laughs quietly* Never pegged my own cousin for saving the whole neighborhood’s leases—yet Sajjad’s gym stays open, Tasha owns her grill, Mersad stays off decoy blocks, and nobody looks over their shoulder. You earned this city.',
      },
    ],
  };
}
