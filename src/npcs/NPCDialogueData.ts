import type { CampaignEndingId } from '../missions/MissionTypes.ts';
import type {
  CharacterMemory,
  CharacterRelationshipState,
  DialogueChoice,
  DialogueTurn,
  NPCBehaviorState,
  SpecialCharacterId,
} from './NPCTypes.ts';

export interface DialogueContext {
  wantedLevel: number;
  isRecruited: boolean;
  behaviorState: NPCBehaviorState;
  hasOtherCompanion: boolean;
  otherCompanionName: string | null;
  completedMissions?: readonly string[];
  storyFlags?: Readonly<Record<string, string>>;
  relationship?: CharacterRelationshipState;
  endingOutcome?: CampaignEndingId | null;
  availableMission?: { id: string; title: string; baseCash: number } | null;
}

interface TaggedLine {
  id: string;
  text: string;
}

function pickWithCooldown(lines: TaggedLine[], memory: CharacterMemory): TaggedLine {
  const fresh = lines.filter((l) => !memory.recentLineIds.includes(l.id));
  const pool = fresh.length > 0 ? fresh : lines;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  memory.recentLineIds.push(chosen.id);
  if (memory.recentLineIds.length > 4) {
    memory.recentLineIds.shift();
  }
  return chosen;
}

export function createDefaultMemory(): CharacterMemory {
  return {
    talkCount: 0,
    hasMet: false,
    suspicionStage: 0,
    trustedPlayer: false,
    wasRecruited: false,
    wasDismissedOrAbandoned: false,
    witnessedTrouble: false,
    attackedByPlayer: false,
    recentLineIds: [],
  };
}

export function getSpecialDialogueTurn(
  specialId: SpecialCharacterId,
  memory: CharacterMemory,
  ctx: DialogueContext,
  nodeId?: string,
): DialogueTurn {
  if (specialId === 'amir') return getAmirTurn(memory, ctx, nodeId);
  if (specialId === 'mersad') return getMersadTurn(memory, ctx, nodeId);
  return getSajjadTurn(memory, ctx, nodeId);
}

function companionManagementChoices(ctx: DialogueContext): DialogueChoice[] {
  const choices: DialogueChoice[] = [];
  if (ctx.behaviorState === 'Waiting') {
    choices.push({ id: 'follow', label: 'Follow me again', action: 'order_follow' });
  } else {
    choices.push({ id: 'wait', label: 'Wait right here', action: 'order_wait' });
  }
  choices.push({ id: 'banter', label: 'Just checking in (Chat)', action: 'next', nextNodeId: 'banter' });
  choices.push({ id: 'dismiss', label: 'We should split up (Dismiss)', action: 'dismiss' });
  choices.push({ id: 'bye', label: 'Keep rolling (Close)', action: 'close' });
  return choices;
}

function recruitOrLeaveChoices(ctx: DialogueContext, recruitLabel: string): DialogueChoice[] {
  if (ctx.relationship?.stance === 'estranged') {
    return [
      { id: 'chat_more', label: 'Hear him out', action: 'next', nextNodeId: 'banter' },
      { id: 'leave', label: 'Back off for now', action: 'close' },
    ];
  }
  const recruitText = ctx.hasOtherCompanion
    ? `${recruitLabel} (Replaces ${ctx.otherCompanionName ?? 'current companion'})`
    : recruitLabel;
  return [
    { id: 'recruit', label: recruitText, action: 'recruit' },
    { id: 'chat_more', label: 'Keep talking', action: 'next', nextNodeId: 'banter' },
    { id: 'leave', label: 'Catch you later', action: 'close' },
  ];
}

function getAmirTurn(
  memory: CharacterMemory,
  ctx: DialogueContext,
  nodeId?: string,
): DialogueTurn {
  const speakerName = 'Amir';
  const speakerRole = '2006 Street Operator';

  if (ctx.isRecruited) {
    if (nodeId === 'banter') {
      const line = pickWithCooldown(
        [
          { id: 'amir_comp_1', text: 'Look, if sirens start wailing, you drive and I will stare out the window like a movie extra.' },
          { id: 'amir_comp_2', text: 'Half these corners owe me fifty bucks, so keep your eyes open and do not park like an amateur.' },
          { id: 'amir_comp_3', text: 'Wait—did that dude in the neon shirt try talking to us? Tell me we are not taking Mersad anywhere important.' },
        ],
        memory,
      );
      return { speakerName, speakerRole, text: line.text, choices: companionManagementChoices(ctx) };
    }
    if (ctx.wantedLevel > 0) {
      return {
        speakerName,
        speakerRole,
        text: 'Bro, the cops are literally breathing down our neck. Drive fast or lay low—do not stop for sightseeing.',
        choices: companionManagementChoices(ctx),
      };
    }
    const compGreeting =
      ctx.relationship?.stance === 'loyal_partner'
        ? 'Right beside you, partner. Any block in Jelly City is ours when you call the shot.'
        : ctx.relationship?.stance === 'strained'
          ? 'Alright, I am in your passenger seat, just keep the heat down and do not short our split again.'
          : 'I got your back, man. Need me to hold down this spot or roll with you?';
    return {
      speakerName,
      speakerRole,
      text: compGreeting,
      choices: companionManagementChoices(ctx),
    };
  }

  if (ctx.wantedLevel > 0) {
    return {
      speakerName,
      speakerRole,
      text: 'Yo—are you insane?! You brought heat right onto my block! Lose the cops before you come stand next to me!',
      choices: [{ id: 'close', label: 'Alright, I am moving!', action: 'close' }],
    };
  }

  if (!nodeId && ctx.availableMission?.id === 'm2_loose_ends') {
    return {
      speakerName,
      speakerRole,
      text: 'Good timing, cousin. My runner vanished somewhere between Midtown Motel and Southport Dock with an unmarked manifest. Grab a car outside the alley and straighten this out.',
      choices: [
        {
          id: `start_${ctx.availableMission.id}`,
          label: `Start Job: ${ctx.availableMission.title} ($${ctx.availableMission.baseCash})`,
          action: 'start_mission',
          missionId: ctx.availableMission.id,
        },
        ...recruitOrLeaveChoices(ctx, 'Hang out first (Recruit Amir)'),
      ],
    };
  }

  if (!nodeId && ctx.availableMission?.id === 'm4_afterhours_ledger') {
    const line =
      ctx.storyFlags?.m3_mersad_verdict === 'exposed'
        ? 'Pressed Mersad like you told me—he pointed straight at Promoter Carlos inside Club Mirage. Ready to chase that lead into Neon Quarter?'
        : 'Covering for Mersad kept the street calm, and he remembered Promoter Carlos at Club Mirage passed him that tip. Ready to roll into Neon Quarter and shake Carlos down?';
    return {
      speakerName,
      speakerRole,
      text: line,
      choices: [
        {
          id: `start_${ctx.availableMission.id}`,
          label: `Start Job: ${ctx.availableMission.title} ($${ctx.availableMission.baseCash})`,
          action: 'start_mission',
          missionId: ctx.availableMission.id,
        },
        ...recruitOrLeaveChoices(ctx, 'Recruit Amir first'),
      ],
    };
  }

  if (!nodeId && ctx.availableMission?.id === 'm8_southport_manifest') {
    const rafi = ctx.storyFlags?.m6_rafi_deal;
    const text =
      rafi === 'cut_deal'
        ? 'Rafi actually held up his end—sent us Southport Dock lock codes while laying low! Take Mersad’s keycard down to Southport Industrial and grab Victor’s freight load.'
        : 'Squeezing Rafi spooked Victor’s depot managers, so Southport will not greet you with open arms. Still—we have Mersad’s keycard now. Ready to boost Victor’s rig?';
    return {
      speakerName,
      speakerRole,
      text,
      choices: [
        {
          id: `start_${ctx.availableMission.id}`,
          label: `Start Job: ${ctx.availableMission.title} ($${ctx.availableMission.baseCash})`,
          action: 'start_mission',
          missionId: ctx.availableMission.id,
        },
        ...recruitOrLeaveChoices(ctx, 'Roll out with Amir first'),
      ],
    };
  }

  if (!nodeId && !memory.trustedPlayer && ctx.completedMissions?.includes('m1_first_contact')) {
    memory.trustedPlayer = true;
    memory.suspicionStage = 4;
  }

  if (!nodeId && ctx.completedMissions?.includes('m12_big_dream_real_city')) {
    const ending = ctx.endingOutcome ?? (ctx.storyFlags?.m12_ending_choice === 'run_the_city' ? 'street_kings' : 'clean_slate');
    const finaleText =
      ending === 'burned_bridges'
        ? 'You kept Victor’s leverage money, left our block divided, and expect to walk up smiling? Take care of Pacific Lofts on your own, cousin—we are not partners anymore.'
        : ending === 'clean_slate'
          ? 'Downtown Core is quiet again, Marco kept Iron Temple, Tasha kept Harborview Bistro—not bad for someone who walked off a greyhound with zero cash. Always proud to call you family.'
          : 'Commercial leases from Pacific Lofts straight to Neon Quarter sitting in our name, Victor out of town, and our whole crew standing. Jelly City belongs to us now—ready to cruise?';
    const roleLabel =
      ending === 'burned_bridges'
        ? 'Distanced Former Partner'
        : ending === 'clean_slate'
          ? 'Jelly City Operator'
          : 'Jelly City Partner';
    return {
      speakerName,
      speakerRole: roleLabel,
      text: finaleText,
      choices:
        ctx.relationship?.stance === 'estranged' || ending === 'burned_bridges'
          ? [{ id: 'leave', label: 'Say nothing and walk off', action: 'close' }]
          : recruitOrLeaveChoices(ctx, 'Roll through the city (Recruit Amir)'),
    };
  }

  if (!nodeId && ctx.relationship?.stance === 'estranged') {
    return {
      speakerName,
      speakerRole: 'Guarded Street Operator',
      text: `Watch your step walking back into my alley. After "${ctx.relationship.lastReason.toLowerCase()}", do not expect me jumping shotgun for fun anytime soon.`,
      choices: [{ id: 'leave', label: 'Alright, I hear you', action: 'close' }],
    };
  }

  if (!nodeId && ctx.relationship?.stance === 'strained') {
    const skimNote =
      ctx.storyFlags?.m1_parcel_cut === 'skim_envelope'
        ? 'Still remember that peeled envelope seam at Commerce Corner, too. '
        : '';
    return {
      speakerName,
      speakerRole,
      text: `${skimNote}We still got unfinished business across the city, so keep your head straight if you want me in the passenger seat.`,
      choices: recruitOrLeaveChoices(ctx, 'Roll with me anyway (Recruit Amir)'),
    };
  }

  if (!nodeId && ctx.completedMissions?.includes('m3_wrong_place')) {
    const verdict = ctx.storyFlags?.m3_mersad_verdict;
    const line =
      verdict === 'exposed'
        ? 'You kept it real about Mersad getting fed that decoy. I got eyes watching Midtown tonight—roll with me if you want backup.'
        : 'Still thinking about that Sunbelt setup. Covering for Mersad bought him breathing room, so let us keep our heads on a swivel.';
    return {
      speakerName,
      speakerRole,
      text: line,
      choices: recruitOrLeaveChoices(ctx, 'Recruit Amir as Companion'),
    };
  }

  if (memory.attackedByPlayer && !nodeId) {
    return {
      speakerName,
      speakerRole,
      text: 'You really swung at me earlier and walked back up smiling? You got nerves, I will give you that. Keep your hands where I can see them.',
      choices: [
        { id: 'apologize', label: 'My bad, Amir. Heat of the moment.', action: 'next', nextNodeId: 'trust_resolve' },
        { id: 'leave', label: 'Forget it.', action: 'close' },
      ],
    };
  }

  if (memory.wasDismissedOrAbandoned && !nodeId && memory.trustedPlayer) {
    return {
      speakerName,
      speakerRole,
      text: 'Oh, look who remembered I exist. Left me standing on the pavement like a parking meter. What do you want now?',
      choices: recruitOrLeaveChoices(ctx, 'Come roll with me again'),
    };
  }

  // First multi-stage progression from casual -> suspicious -> street humor & trust
  if (!memory.trustedPlayer) {
    if (!nodeId) {
      if (memory.talkCount === 0) {
        return {
          speakerName,
          speakerRole,
          text: '"What\'s up, man? You lost or just taking a walk?"',
          choices: [
            { id: 'c1', label: 'Just taking a walk around Jelly City.', action: 'next', nextNodeId: 'suspicion_1' },
            { id: 'c2', label: 'Cool jacket. Looks straight out of 2006.', action: 'next', nextNodeId: 'suspicion_1' },
            { id: 'leave', label: 'Just passing through.', action: 'close' },
          ],
        };
      }
      // Repeat talk before trust unlocked advances suspicion
      if (memory.suspicionStage === 0) nodeId = 'suspicion_1';
      else if (memory.suspicionStage === 1) nodeId = 'suspicion_2';
      else if (memory.suspicionStage === 2) nodeId = 'suspicion_3';
      else nodeId = 'suspicion_4';
    }

    if (nodeId === 'suspicion_1') {
      memory.suspicionStage = Math.max(memory.suspicionStage, 1);
      const line = pickWithCooldown(
        [
          { id: 'amir_s1_a', text: 'So, what\'s up? You been standing here a while, bro. You waiting on a bus that doesn\'t exist?' },
          { id: 'amir_s1_b', text: 'Yeah? Funny—most people just walk past this alley. You got business here, or you admiring the dumpster?' },
        ],
        memory,
      );
      return {
        speakerName,
        speakerRole,
        text: line.text,
        choices: [
          { id: 'stay', label: 'Honestly just checking out the block.', action: 'next', nextNodeId: 'suspicion_2' },
          { id: 'ask', label: 'Wait—are you waiting on somebody?', action: 'next', nextNodeId: 'suspicion_2' },
          { id: 'leave', label: 'Alright, I will let you chill.', action: 'close' },
        ],
      };
    }

    if (nodeId === 'suspicion_2') {
      memory.suspicionStage = Math.max(memory.suspicionStage, 2);
      return {
        speakerName,
        speakerRole,
        text: 'You need something, or you just like staring at people? Seriously, man—you\'re standing closer than a tax auditor.',
        choices: [
          { id: 'direct', label: 'Relax, I just want to know who runs this corner.', action: 'next', nextNodeId: 'suspicion_3' },
          { id: 'joke', label: 'Just making sure your cigarette stays lit.', action: 'next', nextNodeId: 'suspicion_3' },
        ],
      };
    }

    if (nodeId === 'suspicion_3') {
      memory.suspicionStage = Math.max(memory.suspicionStage, 3);
      return {
        speakerName,
        speakerRole,
        text: 'Come on, man. Just say what you came for. I know you didn\'t walk over here for a friendly chat.',
        choices: [
          { id: 'honest', label: 'Not a cop. Just looking for an ally in this crazy city.', action: 'next', nextNodeId: 'suspicion_4' },
          { id: 'tease', label: 'Depends—what exactly are you moving out of that jacket?', action: 'next', nextNodeId: 'suspicion_4' },
        ],
      };
    }

    if (nodeId === 'suspicion_4' || nodeId === 'trust_resolve') {
      memory.trustedPlayer = true;
      memory.suspicionStage = 4;
      memory.attackedByPlayer = false;
      return {
        speakerName,
        speakerRole,
        text: '*chuckles and blows smoke aside* Alright, alright—at least you got a sense of humor. Yeah, I move a little street inventory to keep the rent paid. Don\'t look so shocked, half this city runs on caffeine and bad decisions. You look like you\'re about to cause trouble—want company?',
        choices: recruitOrLeaveChoices(ctx, 'Recruit Amir as Companion'),
      };
    }
  }

  // Trusted repeat banter
  const trustedLine = pickWithCooldown(
    [
      { id: 'amir_t1', text: 'You again? Man, you treat my corner like a drive-thru. Good timing though—slow hour.' },
      { id: 'amir_t2', text: 'Saw Sajjad flexing at a stop sign across the street earlier. That guy needs a hobby besides screaming at mirrors.' },
      { id: 'amir_t3', text: 'Mersad walked past ten minutes ago asking if I knew any single girls at 2 PM. Somebody take his phone away.' },
      { id: 'amir_t4', text: 'If we grab a fast car, let me ride shotgun. I am not walking across four blocks in these sneakers.' },
    ],
    memory,
  );
  return {
    speakerName,
    speakerRole,
    text: trustedLine.text,
    choices: recruitOrLeaveChoices(ctx, 'Recruit Amir as Companion'),
  };
}

function getMersadTurn(
  memory: CharacterMemory,
  ctx: DialogueContext,
  nodeId?: string,
): DialogueTurn {
  const speakerName = 'Mersad';
  const speakerRole = 'Nightlife Drifter & Party Hunter';

  if (ctx.isRecruited) {
    if (nodeId === 'banter') {
      const line = pickWithCooldown(
        [
          { id: 'mersad_c1', text: 'Wait—are we going to a club or are we just driving in circles? Either way, turn the imaginary music up!' },
          { id: 'mersad_c2', text: 'Bro, if we pass any cute girls, slow down to like 5 km/h so I can lean out the window and look mysterious.' },
          { id: 'mersad_c3', text: 'I only slept twenty minutes since Thursday, so if I start screaming at a lamppost, just keep driving.' },
        ],
        memory,
      );
      return { speakerName, speakerRole, text: line.text, choices: companionManagementChoices(ctx) };
    }
    return {
      speakerName,
      speakerRole,
      text: 'Yo!! What\'s the move?! Tell me we\'re crashing a party or stealing a sports car!',
      choices: companionManagementChoices(ctx),
    };
  }

  if (nodeId === 'rebound_reply') {
    const line = pickWithCooldown(
      [
        { id: 'mersad_r1', text: 'Seriously?! Dude, she told me I dress like a broken arcade machine and then blocked me! Wait—where was I going with this? Oh right, tonight is gonna be different. Let\'s roll!' },
        { id: 'mersad_r2', text: 'Man, I was doing fine until she started talking about her ex for forty minutes straight. Anyway, forget her—do you know where the actual parties are in this town?!' },
      ],
      memory,
    );
    return {
      speakerName,
      speakerRole,
      text: line.text,
      choices: recruitOrLeaveChoices(ctx, 'Take Mersad along (Recruit)'),
    };
  }

  if (nodeId === 'banter') {
    const line = pickWithCooldown(
      [
        { id: 'mersad_b1', text: 'Wait, hold on—why are we standing here? Is there a party behind that warehouse? No wait, that\'s just a dumpster. Still kinda lit though.' },
        { id: 'mersad_b2', text: 'Bro, I swear tonight\'s gonna be legendary. Last night I accidentally followed a stray dog into a taco shop thinking it was an afterparty.' },
        { id: 'mersad_b3', text: 'Amir told me to stop wearing sunglasses indoors, and Sajjad tried to bench-press my scooter. These guys don\'t understand nightlife fashion.' },
      ],
      memory,
    );
    return {
      speakerName,
      speakerRole,
      text: line.text,
      choices: recruitOrLeaveChoices(ctx, 'Recruit Mersad as Companion'),
    };
  }

  if (memory.wasDismissedOrAbandoned && memory.hasMet) {
    return {
      speakerName,
      speakerRole,
      text: 'BRO! You ditched me!! I thought we were about to hit the strip! Okay I already forgot why I was mad—are we going somewhere or what?!',
      choices: recruitOrLeaveChoices(ctx, 'Recruit Mersad again'),
    };
  }

  if (!nodeId && ctx.availableMission?.id === 'm3_wrong_place') {
    return {
      speakerName,
      speakerRole,
      text: 'BRO!! Forget my ex for two seconds—my guy’s cousin’s DJ left an unmarked VIP supply crate at Sunbelt Gas on the southeast corner! Completely unguarded! Probably! You driving or what?!',
      choices: [
        {
          id: `start_${ctx.availableMission.id}`,
          label: `Start Job: ${ctx.availableMission.title} ($${ctx.availableMission.baseCash})`,
          action: 'start_mission',
          missionId: ctx.availableMission.id,
        },
        ...recruitOrLeaveChoices(ctx, 'Just roll around first (Recruit Mersad)'),
      ],
    };
  }

  if (!nodeId && ctx.availableMission?.id === 'm7_two_doors_down') {
    return {
      speakerName,
      speakerRole,
      text: 'Okay DO NOT LAUGH—I swiped a keycard off Victor’s coat at Mirage to actually pull my weight for once, dropped it on Oakwood Basketball Court, and two giant dudes chased me into a bush! Help me get it back?!',
      choices: [
        {
          id: `start_${ctx.availableMission.id}`,
          label: `Start Job: ${ctx.availableMission.title} ($${ctx.availableMission.baseCash})`,
          action: 'start_mission',
          missionId: ctx.availableMission.id,
        },
        ...recruitOrLeaveChoices(ctx, 'Cruise first (Recruit Mersad)'),
      ],
    };
  }

  if (!nodeId && ctx.completedMissions?.includes('m12_big_dream_real_city')) {
    const ending = ctx.endingOutcome ?? (ctx.storyFlags?.m12_ending_choice === 'run_the_city' ? 'street_kings' : 'clean_slate');
    const text =
      ending === 'burned_bridges'
        ? 'Hey... good job grabbing Victor’s briefcase or whatever, bro. Seriously, enjoy the cash. After how you treated everybody on the way up, I am staying on my own side of town.'
        : ending === 'clean_slate'
          ? 'YO—Tasha actually named a breakfast burrito after me at Harborview Bistro?! Still hitting Club Mirage every weekend too! Best crazy week of my life, bro!!'
          : 'EXECUTIVE NIGHTLIFE ADVISOR AT CLUB MIRAGE! Tell Amir I already picked out three velvet ropes and zero decoy crates!! Ready to ride?!';
    return {
      speakerName,
      speakerRole:
        ending === 'burned_bridges'
          ? 'Solo Nightlife Drifter'
          : ending === 'street_kings'
            ? 'Mirage VIP Coordinator'
            : 'Nightlife Connector',
      text,
      choices:
        ctx.relationship?.stance === 'estranged' || ending === 'burned_bridges'
          ? [{ id: 'leave', label: 'Catch you around, Mersad', action: 'close' }]
          : recruitOrLeaveChoices(ctx, 'Hit the streets with Mersad (Recruit)'),
    };
  }

  if (!nodeId && ctx.relationship?.stance === 'estranged') {
    return {
      speakerName,
      speakerRole: 'Bitter Nightlife Drifter',
      text: 'Bro, no hard feelings? Actually—yeah, hard feelings! After leaving me holding the bag and exposing me on the block, find your own ride around town!',
      choices: [{ id: 'leave', label: 'Leave him be', action: 'close' }],
    };
  }

  if (!nodeId && ctx.relationship?.stance === 'loyal_partner') {
    return {
      speakerName,
      speakerRole: 'Trusted Crew Connector',
      text: 'YO!! My real day-one! Half of Neon Quarter owes me VIP bracelets after you backed me—whenever you say the word, I am jumping in shotgun!',
      choices: recruitOrLeaveChoices(ctx, 'Roll out with Mersad (Loyal Partner)'),
    };
  }

  if (!nodeId && ctx.completedMissions?.includes('m3_wrong_place')) {
    const verdict = ctx.storyFlags?.m3_mersad_verdict;
    const reactionText =
      verdict === 'exposed'
        ? 'YO! Amir texted me forty angry question marks! Did you tell him about the promoter?! I swear I thought there was VIP gear in that crate, bro!!'
        : 'WAIT—Amir did not even yell at me when I walked past his block?! Did you cover for me?! Legend!! Next club VIP section is on me—once I get paid!!';
    return {
      speakerName,
      speakerRole,
      text: reactionText,
      choices: recruitOrLeaveChoices(ctx, 'Hop in with me, let\'s cruise (Recruit)'),
    };
  }

  const opener = pickWithCooldown(
    [
      { id: 'mersad_o1', text: 'Bro, that girl dumped me again. I\'m looking for someone new. You don\'t know anyone?' },
      { id: 'mersad_o2', text: 'Man, I need a party. Like, an actual party. Also that girl dumped me again—please tell me you know somebody fun around here?' },
      { id: 'mersad_o3', text: 'Wait, whoa—hey! Did she just drive past? Never mind, wrong car. Bro, she dumped me again. I\'m looking for someone new, hook a guy up!' },
    ],
    memory,
  );

  return {
    speakerName,
    speakerRole,
    text: opener.text,
    choices: [
      { id: 'rebound', label: 'Wait, what happened this time?', action: 'next', nextNodeId: 'rebound_reply' },
      ...recruitOrLeaveChoices(ctx, 'Hop in with me, let\'s cruise (Recruit)'),
    ],
  };
}

function getSajjadTurn(
  memory: CharacterMemory,
  ctx: DialogueContext,
  nodeId?: string,
): DialogueTurn {
  const speakerName = 'Sajjad';
  const speakerRole = 'Unapologetic Gym Menace';

  if (ctx.isRecruited) {
    if (nodeId === 'banter') {
      const line = pickWithCooldown(
        [
          { id: 'saj_c1', text: 'Drive faster! Wind resistance is good for my jaw definition, and your driving is ruining my aesthetic.' },
          { id: 'saj_c2', text: 'Wait—stop talking. Look at my triceps right now. Even sitting down I look like an action figure.' },
          { id: 'saj_c3', text: 'If somebody starts a fight, let me go first. I need the cardio—actually no, cardio kills gains, just watch me intimidate them.' },
        ],
        memory,
      );
      return { speakerName, speakerRole, text: line.text, choices: companionManagementChoices(ctx) };
    }
    return {
      speakerName,
      speakerRole,
      text: 'Hold on—let me hit a quick double-bicep first. Alright, what\'s the plan, stick-arms?',
      choices: companionManagementChoices(ctx),
    };
  }

  if (nodeId === 'flex_interrupt') {
    const line = pickWithCooldown(
      [
        { id: 'saj_f1', text: '*TURNS SIDEWAYS AND FLEXES VIOLENTLY* Bro, look at these arms. Tell me that\'s not insane. What were you even saying? Doesn\'t matter, I wasn\'t listening anyway.' },
        { id: 'saj_f2', text: '*PUFFS CHEST* I swear my chest got bigger just standing here while you blinked. Also, fix your posture man, you look like a melted candle.' },
      ],
      memory,
    );
    return {
      speakerName,
      speakerRole,
      text: line.text,
      choices: recruitOrLeaveChoices(ctx, 'Fine, come flex beside me (Recruit)'),
    };
  }

  if (nodeId === 'banter') {
    const line = pickWithCooldown(
      [
        { id: 'saj_b1', text: 'Bro, I don\'t even know what you\'re talking about. Look at my shoulders. Look at the shadows on these delts. Pure granite.' },
        { id: 'saj_b2', text: 'You eat carbs after 6 PM? Disgusting. Yesterday I deadlifted a park bench just because it looked at me weak.' },
        { id: 'saj_b3', text: 'Mersad asked me for dating advice and I told him to do 400 lateral raises. He got dumped anyway—clearly skipped traps.' },
      ],
      memory,
    );
    return {
      speakerName,
      speakerRole,
      text: line.text,
      choices: recruitOrLeaveChoices(ctx, 'Recruit Sajjad as Companion'),
    };
  }

  if (memory.attackedByPlayer && !nodeId) {
    return {
      speakerName,
      speakerRole,
      text: 'HAHAHA! Did you actually try punching my abs?! My core ate your knuckles for breakfast, bro! Want round two or do you want backup?',
      choices: recruitOrLeaveChoices(ctx, 'Okay tough guy, join me (Recruit)'),
    };
  }

  if (!nodeId && ctx.availableMission?.id === 'm5_heavy_diplomacy') {
    return {
      speakerName,
      speakerRole,
      text: 'Hold every pose—some slick Harborview suit named Victor tried extorting Coach Marco at Iron Temple Gym! Nobody threatens my squat racks! Come to the gym with me—just prove you can hit the heavy bag first.',
      choices: [
        {
          id: `start_${ctx.availableMission.id}`,
          label: `Start Job: ${ctx.availableMission.title} ($${ctx.availableMission.baseCash})`,
          action: 'start_mission',
          missionId: ctx.availableMission.id,
        },
        ...recruitOrLeaveChoices(ctx, 'Recruit Sajjad as Companion'),
      ],
    };
  }

  if (!nodeId && ctx.availableMission?.id === 'm10_concrete_and_iron') {
    return {
      speakerName,
      speakerRole,
      text: 'Alright... stop smirking. Victor’s trucks are outside Jelly Mall and Auto Showroom moving on Iron Temple’s equipment right now. Even massive traps need a driver—let’s crush their convoy!',
      choices: [
        {
          id: `start_${ctx.availableMission.id}`,
          label: `Start Job: ${ctx.availableMission.title} ($${ctx.availableMission.baseCash})`,
          action: 'start_mission',
          missionId: ctx.availableMission.id,
        },
        ...recruitOrLeaveChoices(ctx, 'Recruit Sajjad as Companion'),
      ],
    };
  }

  if (!nodeId && ctx.completedMissions?.includes('m12_big_dream_real_city')) {
    const ending = ctx.endingOutcome ?? (ctx.storyFlags?.m12_ending_choice === 'run_the_city' ? 'street_kings' : 'clean_slate');
    const text =
      ending === 'burned_bridges'
        ? 'Marco kept the doors locked at Iron Temple just in case YOU tried knocking. You threw cash around like Victor—go hit curls with your bank account, stick-arms.'
        : ending === 'clean_slate'
          ? 'Victor is history, Marco kept Iron Temple Gym clean without shady landlords, and you held your ground in Downtown Core! Honestly? Maybe 60% of my upper-body presence rubbed off on you. Keep lifting!'
          : 'Victor is history, our crew controls the block from Iron Temple to Neon Quarter, and nobody touches Coach Marco’s squat racks! Honestly? Maybe 65% of my upper-body presence rubbed off on you!';
    return {
      speakerName,
      speakerRole: 'Iron Temple Heavyweight',
      text,
      choices:
        ctx.relationship?.stance === 'estranged' || ending === 'burned_bridges'
          ? [{ id: 'leave', label: 'Step back from the park lawn', action: 'close' }]
          : recruitOrLeaveChoices(ctx, 'Roll out with Sajjad (Recruit)'),
    };
  }

  if (!nodeId && ctx.relationship?.stance === 'estranged') {
    return {
      speakerName,
      speakerRole: 'Hostile Gym Menace',
      text: 'Do not walk up flexing near me after taking Victor’s handouts behind Iron Temple’s back! Carry your own groceries, stick-arms—I am not spotting you.',
      choices: [{ id: 'leave', label: 'Walk away', action: 'close' }],
    };
  }

  if (!nodeId && ctx.relationship?.stance === 'loyal_partner') {
    return {
      speakerName,
      speakerRole: 'Iron Temple Partner',
      text: 'Okay, upgrade complete: stick-arms officially graduated to iron cable! Nobody in Jelly City messes with our block while we stand shoulder to delts!',
      choices: recruitOrLeaveChoices(ctx, 'Roll out with Sajjad (Loyal Partner)'),
    };
  }

  if (!nodeId && ctx.completedMissions?.includes('m3_wrong_place')) {
    return {
      speakerName,
      speakerRole,
      text: 'Heard you survived a two-star Sunbelt sting, stick-arms! Clearly my workout tips gave you elite getaway stamina. Keep the pump alive!',
      choices: recruitOrLeaveChoices(ctx, 'Recruit Sajjad as Companion'),
    };
  }

  if (!nodeId && ctx.completedMissions?.includes('m1_first_contact')) {
    return {
      speakerName,
      speakerRole,
      text: 'You actually got that Commerce parcel to Amir without folding? Respect. Still skipping leg day though, I can tell.',
      choices: [
        { id: 'flex', label: 'Are you seriously flexing at nothing?', action: 'next', nextNodeId: 'flex_interrupt' },
        ...recruitOrLeaveChoices(ctx, 'Recruit Sajjad as Companion'),
      ],
    };
  }

  const opener = pickWithCooldown(
    [
      { id: 'saj_o1', text: 'Why are you walking like that? Fix your posture, man. Wait, hold on—let me hit a pose before you speak.' },
      { id: 'saj_o2', text: 'Bro, look at these arms. Tell me that\'s not insane. You even lift, or do you just jog around looking aerodynamic?' },
      { id: 'saj_o3', text: 'I swear my chest got bigger just standing here. Seriously, stand back two feet—you\'re blocking my sunlight.' },
    ],
    memory,
  );

  return {
    speakerName,
    speakerRole,
    text: opener.text,
    choices: [
      { id: 'flex', label: 'Are you seriously flexing at nothing?', action: 'next', nextNodeId: 'flex_interrupt' },
      ...recruitOrLeaveChoices(ctx, 'Recruit Sajjad as Companion'),
    ],
  };
}

export function getPedestrianDialogueTurn(name: string, memory: CharacterMemory): DialogueTurn {
  const line = pickWithCooldown(
    [
      { id: 'ped_1', text: 'Watch where you\'re going—drivers around Sunview Park never check their mirrors.' },
      { id: 'ped_2', text: 'Some shirtless muscle guy just yelled at a trash can about protein intake. Love this city.' },
      { id: 'ped_3', text: 'Saw a dude in a loud neon shirt near the motel begging strangers for club directions.' },
      { id: 'ped_4', text: 'Word of advice: don\'t linger too long by the Pacific brick alley unless you know Amir.' },
      { id: 'ped_5', text: 'Hot afternoon in Jelly City. Feels like everyone\'s driving 80 in a 40 zone.' },
    ],
    memory,
  );
  return {
    speakerName: name,
    speakerRole: 'Jelly City Citizen',
    text: line.text,
    choices: [{ id: 'close', label: 'See ya', action: 'close' }],
  };
}
