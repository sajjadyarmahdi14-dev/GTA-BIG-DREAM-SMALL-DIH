import { SIDEWALK_TOP_Y } from '../world/WorldMapData.ts';
import type { MissionDefinition } from './MissionTypes.ts';

export const STORY_MISSIONS: MissionDefinition[] = [
  {
    id: 'm1_first_contact',
    order: 1,
    title: 'First Contact',
    subtitle: 'Sunview Park • Chapter 1',
    description:
      'Just off the bus in Jelly City with empty pockets. Check in with Sajjad on the east lawn of Sunview Park—he is holding a burner drop for your cousin Amir up in Downtown North.',
    prerequisites: [],
    starterKind: 'marker',
    starterPosition: {
      x: 0,
      y: SIDEWALK_TOP_Y,
      z: 12.0,
      radius: 2.8,
      label: 'Sunview Park South Entrance',
    },
    introDialogues: [
      {
        speaker: 'Amir (Pager)',
        role: '2006 Street Operator',
        text: 'Welcome off the bus, cousin. Before you trek up to my alley in Downtown North, cut east across Sunview Park and talk to Sajjad—he knows where the first drop is.',
      },
    ],
    stages: [
      {
        id: 'm1_s1_meet_sajjad',
        label: 'Talk to Sajjad at Sunview Park East',
        kind: 'talk_npc',
        npcId: 'special-sajjad',
        target: {
          x: 18.5,
          y: SIDEWALK_TOP_Y,
          z: -3.5,
          radius: 3.6,
          label: 'Sajjad',
        },
        dialogueOnComplete: [
          {
            speaker: 'Sajjad',
            role: 'Sunview Heavyweight',
            npcId: 'special-sajjad',
            text: 'Yo—eyes up, traps wide! You’re Amir’s out-of-town cousin? Look, I am mid-pump so I am not running errands across 32nd.',
          },
          {
            speaker: 'Sajjad',
            role: 'Sunview Heavyweight',
            npcId: 'special-sajjad',
            text: 'Someone stashed a burner parcel south in the Commerce Corner Plaza walkway. Grab it without drawing police heat, then take it up to Amir in Pacific Alley.',
          },
        ],
      },
      {
        id: 'm1_s2_commerce_stash',
        label: 'Pick up the burner parcel at Commerce Corner Plaza',
        kind: 'interact_spot',
        interactPrompt: 'pick up Burner Parcel',
        target: {
          x: 0,
          y: SIDEWALK_TOP_Y,
          z: 51.5,
          radius: 3.4,
          label: 'Commerce Corner Plaza',
        },
        optional: {
          id: 'm1_opt_no_heat',
          label: 'Bonus: Stay clean (No Wanted Stars)',
          bonusCash: 100,
          rule: 'no_wanted_during_stage',
        },
      },
      {
        id: 'm1_s3_deliver_amir',
        label: 'Deliver the parcel to Amir at Pacific Brick Lofts Alley',
        kind: 'talk_npc',
        npcId: 'special-amir',
        target: {
          x: 64,
          y: SIDEWALK_TOP_Y,
          z: -44.5,
          radius: 3.6,
          label: 'Amir (Pacific Lofts Alley)',
        },
      },
    ],
    completionDialogues: [
      {
        speaker: 'Amir',
        role: '2006 Street Operator',
        npcId: 'special-amir',
        text: 'Alright... you navigated Commerce Corner up to Pacific Alley without dragging half the JCPD behind you. Not bad for day one.',
      },
      {
        speaker: 'Amir',
        role: '2006 Street Operator',
        npcId: 'special-amir',
        text: 'Take this cut for your pocket. Catch your breath, check out the streets, and talk to me again when you are ready for wheels and real money.',
      },
    ],
    reward: {
      baseCash: 350,
      label: 'First Cut Delivered',
    },
    replayable: false,
    failOnWasted: false,
  },

  {
    id: 'm2_loose_ends',
    order: 2,
    title: 'Loose Ends',
    subtitle: 'Pacific Alley -> Southport -> Civic Terrace • Chapter 2',
    description:
      'Amir’s runner vanished between Midtown Motel and Southport Warehouse leaving an unmarked manifest floating. Grab a ride, press Mersad outside the motel, recover the ledger at Southport Dock, and stash it atop Civic Arcade Terrace.',
    prerequisites: ['m1_first_contact'],
    starterKind: 'npc_or_marker',
    starterNpcId: 'special-amir',
    starterPosition: {
      x: 64,
      y: SIDEWALK_TOP_Y,
      z: -44.5,
      radius: 3.2,
      label: 'Amir — Pacific Brick Lofts',
    },
    introDialogues: [],
    stages: [
      {
        id: 'm2_s1_get_car',
        label: 'Get inside any nearby vehicle',
        kind: 'enter_vehicle',
      },
      {
        id: 'm2_s2_drive_motel',
        label: 'Drive to Midtown Motel courtyard',
        kind: 'drive_to_location',
        target: {
          x: -46,
          y: SIDEWALK_TOP_Y,
          z: 8,
          radius: 10.0,
          label: 'Midtown Motel Lot',
        },
        optional: {
          id: 'm2_opt_clean_drive',
          label: 'Bonus: Arrive with 0 Wanted Stars',
          bonusCash: 150,
          rule: 'no_wanted_during_stage',
        },
      },
      {
        id: 'm2_s3_talk_mersad',
        label: 'Question Mersad outside Midtown Motel',
        kind: 'talk_npc',
        npcId: 'special-mersad',
        target: {
          x: -46.5,
          y: SIDEWALK_TOP_Y + 0.04,
          z: 2.5,
          radius: 3.6,
          label: 'Mersad',
        },
        dialogueOnComplete: [
          {
            speaker: 'Mersad',
            role: 'Nightlife Drifter & Party Hunter',
            npcId: 'special-mersad',
            text: 'Wait—you’re asking ME?! Okay, look, yeah! Some nervous dude in a hoodie tripped right by the motel sign and panicked!',
          },
          {
            speaker: 'Mersad',
            role: 'Nightlife Drifter & Party Hunter',
            npcId: 'special-mersad',
            text: 'He dropped a clipboard and bolted! Check up on top of the Southport Loading Dock southwest of here—climb the east side step onto the dock!',
          },
        ],
      },
      {
        id: 'm2_s4_southport_dock',
        label: 'Climb onto Southport Loading Dock and recover the manifest',
        kind: 'interact_spot',
        interactPrompt: 'collect Courier Manifest',
        target: {
          x: -64,
          y: SIDEWALK_TOP_Y + 1.0,
          z: 74,
          radius: 4.5,
          label: 'Southport Loading Dock',
        },
        dialogueOnComplete: [
          {
            speaker: 'Amir (Pager)',
            role: '2006 Street Operator',
            text: 'Good—you got the manifest. Too hot to walk it straight back here. Head east to Civic Arcade, climb the concrete stairs, and stash the ledger on the upper terrace.',
          },
        ],
      },
      {
        id: 'm2_s5_civic_terrace',
        label: 'Climb Civic Arcade stairs and stash ledger on upper terrace',
        kind: 'interact_spot',
        interactPrompt: 'stash Courier Ledger',
        target: {
          x: 52,
          y: SIDEWALK_TOP_Y + 2.0,
          z: -3.5,
          radius: 4.0,
          label: 'Civic Terrace Roof Drop',
        },
      },
    ],
    completionDialogues: [
      {
        speaker: 'Amir (Pager)',
        role: '2006 Street Operator',
        text: 'Ledger secured on the Civic terrace. Clean route work, cousin. Mersad just texted saying he spotted a bigger score near Sunbelt Gas—go hear him out at Midtown, just keep your guard up.',
      },
    ],
    reward: {
      baseCash: 750,
      label: 'Manifest Recovered',
    },
    replayable: false,
    failOnWasted: false,
  },

  {
    id: 'm3_wrong_place',
    order: 3,
    title: 'Wrong Place, Wrong Time',
    subtitle: 'Midtown -> Sunbelt Gas -> Pacific Alley • Chapter 3',
    description:
      'Mersad swears his promoter friend left an unguarded VIP supply crate at Sunbelt Gas on the southeast corner. Drive out there, crack it open, survive whatever happens, and report back to Amir.',
    prerequisites: ['m2_loose_ends'],
    starterKind: 'npc_or_marker',
    starterNpcId: 'special-mersad',
    starterPosition: {
      x: -46.5,
      y: SIDEWALK_TOP_Y + 0.04,
      z: 2.5,
      radius: 3.2,
      label: 'Mersad — Midtown Motel',
    },
    introDialogues: [],
    stages: [
      {
        id: 'm3_s1_drive_sunbelt',
        label: 'Drive to Sunbelt Gas & Service Station (SE)',
        kind: 'drive_to_location',
        target: {
          x: 126,
          y: SIDEWALK_TOP_Y,
          z: 128,
          radius: 10.5,
          label: 'Sunbelt Gas & Service',
        },
      },
      {
        id: 'm3_s2_grab_crate',
        label: 'Open the VIP supply crate beside the gas storefront',
        kind: 'interact_spot',
        interactPrompt: 'open VIP Supply Crate',
        target: {
          x: 136,
          y: SIDEWALK_TOP_Y,
          z: 124,
          radius: 3.6,
          label: 'Sunbelt Storefront Crate',
        },
        dialogueOnComplete: [
          {
            speaker: 'SILENT ALARM',
            role: 'Sunbelt Decoy Crate',
            text: 'No cash, no gear—just a blinking police transponder wired to a loud dispatch relay!',
          },
          {
            speaker: 'JCPD DISPATCH',
            role: 'Sting Operation Active!',
            text: 'ALL UNITS TO SUNBELT GAS! Suspect plates tagged at the pumps—floor it out of the southeast quadrant and shake the cruisers!',
          },
        ],
        onEnterEffects: ['trigger_ambush_wanted_2'],
      },
      {
        id: 'm3_s3_escape_police',
        label: 'Lose the Police and clear your Wanted Level',
        kind: 'escape_wanted',
        optional: {
          id: 'm3_opt_high_hp',
          label: 'Bonus: Escape cleanly with >= 60% Health',
          bonusCash: 250,
          rule: 'min_health_60',
        },
        dialogueOnComplete: [
          {
            speaker: 'Amir (Pager)',
            role: '2006 Street Operator',
            text: 'Scanner just went quiet—looks like you shook them. Get back to Pacific Brick Lofts Alley right now and tell me what Mersad got you into.',
          },
        ],
      },
      {
        id: 'm3_s4_report_amir',
        label: 'Report to Amir at Pacific Brick Lofts Alley',
        kind: 'talk_npc',
        npcId: 'special-amir',
        target: {
          x: 64,
          y: SIDEWALK_TOP_Y,
          z: -44.5,
          radius: 3.6,
          label: 'Amir (Safe Alley)',
        },
        decisionOnComplete: {
          speaker: 'Amir',
          role: '2006 Street Operator',
          npcId: 'special-amir',
          text: 'Sunbelt Gas was a JCPD decoy sting?! Mersad swore that crate came from a club promoter. Tell me straight, cousin—how do you want to play this?',
          options: [
            {
              id: 'm3_dec_cover',
              label: 'Cover for Mersad — he got played, he is not a snitch (+$200 Cut)',
              bonusCash: 200,
              storyFlagKey: 'm3_mersad_verdict',
              storyFlagValue: 'covered',
              replyDialogue: [
                {
                  speaker: 'Amir',
                  role: '2006 Street Operator',
                  npcId: 'special-amir',
                  text: 'Alright... you walked out of a two-star police trap in one piece, so I will trust your read on him. Here is your full cut plus an extra loyalty envelope.',
                },
                {
                  speaker: 'Amir',
                  role: '2006 Street Operator',
                  npcId: 'special-amir',
                  text: 'Keep Mersad close and quiet—when the city opens up next chapter, we are hunting down whoever planted that decoy crate.',
                },
              ],
            },
            {
              id: 'm3_dec_expose',
              label: 'Expose the leak — tell Amir to press Mersad for the tipster (+$400 Intel Pay)',
              bonusCash: 400,
              storyFlagKey: 'm3_mersad_verdict',
              storyFlagValue: 'exposed',
              replyDialogue: [
                {
                  speaker: 'Amir',
                  role: '2006 Street Operator',
                  npcId: 'special-amir',
                  text: 'Smart not sugarcoating it. If somebody fed Mersad bait to tag my runners, I am locking down Downtown North tonight.',
                },
                {
                  speaker: 'Amir',
                  role: '2006 Street Operator',
                  npcId: 'special-amir',
                  text: 'Take this hazard pay for surviving the setup. Lay low for now—next chapter, Mersad is giving us a name.',
                },
              ],
            },
          ],
        },
      },
    ],
    completionDialogues: [],
    reward: {
      baseCash: 1500,
      label: 'Survived the Sting',
    },
    replayable: false,
    failOnWasted: true,
  },
];
