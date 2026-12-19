import { describe, expect, it } from 'vitest';
import { parseIncidents } from './chp';
import { plainCause, tidyDetail } from './chp-plain';

describe('plainCause', () => {
  it('says what happened, which lanes and who is there', () => {
    expect(plainCause(['[14] 1185 97', '[9] SIGALERT ISSUED FOR 2 HRS #3 #4 LNS', '[6] BLKG #3 AND #4 LNS', '[3] SEMI OVERTURNED', '[1] 2 VEH TC'], 'crash')).toBe(
      "Overturned big rig. 2 vehicles involved. Lanes 3 and 4 blocked (CHP counts lanes from the left). Tow truck on scene. SigAlert issued, CHP's estimate 2 hours.",
    );
    expect(plainCause(['[5] FIRE 97', '[2] SEMI FULLY ENGULFED', '[1] BLKG SLOW LN AND RS'], 'fire')).toBe('Big rig on fire. Right (slow) lane blocked. Fire crew on scene.');
    expect(plainCause(['[1] ALL LNS BLOCKED'], 'crash')).toBe('All lanes blocked.');
  });

  it('never calls a numbered lane left or right', () => {
    const text = plainCause(['[6] BLKG #3 AND #4 LNS'], 'crash');
    expect(text).toContain('Lanes 3 and 4 blocked');
    expect(text).not.toMatch(/right|left lane/i);
  });

  it('says nothing when the notes are doubtful, denied or about another log', () => {
    expect(plainCause(['[3] POSS OVERTURNED', '[2] UNK IF BLKG', '[1] NEG 1141'], 'crash')).toBe('');
    expect(plainCause(['[2] NO SEMI INVOLVED'], 'crash')).toBe('');
    expect(plainCause(['[9] UNK IF 1 IN THE SAME AS LOG IN0734 - RP ADV FULLY BLOCKING THE SLOW LN'], 'hazard')).toBe('');
    expect(plainCause([], 'crash')).toBe('');
    expect(plainCause(['[6] NB 15 3/4 LN CLOSED TIL 0430'], 'roadwork')).toBe('');
  });

  it('lets a newer line outrank older ones', () => {
    expect(plainCause(['[20] ALL LNS OPEN', '[14] 1185 97', '[6] BLKG #3 AND #4 LNS', '[3] SEMI OVERTURNED'], 'crash')).toBe(
      'Overturned big rig. A newer line in the CHP log says the lanes are clear. Tow truck on scene.',
    );
    expect(plainCause(['[7] CANCEL SIGALERT', '[5] SIGALERT ISSUED', '[2] ALL LNS BLOCKED'], 'crash')).toBe('All lanes blocked. SigAlert cancelled.');
    // The order the lines arrive in does not matter; their numbers do.
    expect(plainCause(['[6] BLKG #3 AND #4 LNS', '[20] ALL LNS OPEN'], 'crash')).toBe('A newer line in the CHP log says the lanes are clear.');
  });

  it('reads shoulders, the divider and things in a lane', () => {
    expect(plainCause(['[4] NEG BLKG ON RS', '[2] WHI TOYT VS CD', '[1] SOLO VEH SPUN OUT'], 'crash')).toBe('Vehicle spun out. Hit the center divider. Not blocking lanes.');
    expect(plainCause(['[2] LADDER IN #2 LN'], 'hazard')).toBe('Ladder on the road. In lane 2 (CHP counts lanes from the left).');
    expect(plainCause(['[3] VEH ON RS W/ FLAT TIRE', '[1] 1125'], 'hazard')).toBe('Vehicle with a flat tire. On the right shoulder.');
  });

  it('reads BLK as black, not blocked, when a vehicle follows', () => {
    expect(plainCause(['[2] BLK SD - 1125 IN SLW LN'], 'hazard')).toBe('In the right (slow) lane.');
    expect(plainCause(['[2] BLK HOND ON RS'], 'hazard')).toBe('On the right shoulder.');
    expect(plainCause(['[2] BLK #2 LN'], 'hazard')).toBe('Lane 2 blocked (CHP counts lanes from the left).');
  });

  it('does not merge lane numbers from two directions', () => {
    expect(plainCause(['[35] BLKING EB #2 ANSD WB #1 LNS [Shared]', '[1] 3 VEH TC'], 'crash')).toBe('3 vehicles involved. Lanes blocked in both directions.');
  });

  it('adds up lanes from several lines', () => {
    expect(plainCause(['[53] B75-152 HOLDING THE #1 LN [Shared]', '[4] SEMI IN SLW LN'], 'hazard')).toBe('Involves a big rig. Lane 1 and the right (slow) lane blocked (CHP counts lanes from the left).');
  });

  it('leaves "SV" alone: the CHP glossary says suspect vehicle, not solo vehicle', () => {
    expect(plainCause(['[1] SV LAST SEEN NB'], 'other')).toBe('');
  });

  it('strips tags and phone numbers', () => {
    expect(tidyDetail('[46] [Rotation Request Comment] 1039 FIRST CHOICE TOW 909-429-4412 [Shared]')).toBe('1039 FIRST CHOICE TOW');
  });

  it('is filled in on incidents read from the feed', () => {
    const d = (x: string) => `<details><DetailTime>"Dec 11 2026 10:58AM"</DetailTime><IncidentDetail>"${x}"</IncidentDetail></details>`;
    const xml = `<State><Center ID="INHB"><Dispatch ID="INCC"><Log ID="261211IN0400"><LogTime>"Dec 11 2026 10:58AM"</LogTime><LogType>"1183-Trfc Collision-Unkn Inj"</LogType><Location>"Sr330 N / Live Oak Dr"</Location><LocationDesc>""</LocationDesc><Area>"Arrowhead"</Area><LATLON>"34157450:117184710"</LATLON><LogDetails>${d('[3] BLKG #1 LN')}${d('[1] SEMI JACKKNIFED')}</LogDetails></Log></Dispatch></Center></State>`;
    const [i] = parseIncidents(xml);
    expect(i.plain).toBe('Jackknifed big rig. Lane 1 blocked (CHP counts lanes from the left).');
  });
});
