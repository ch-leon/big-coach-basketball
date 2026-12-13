/** First save format that can hold executable competition cap rewards. */
export const COMPETITION_CAP_REWARD_SAVE_VERSION = 49;

/** First save format that can hold a settled League title prize. */
export const LEAGUE_TITLE_PRIZE_SAVE_VERSION = 50;

/** First save format with roguelite setup and a saved opening pack. */
export const ROGUELITE_OPENING_SAVE_VERSION = 51;

/**
 * First save format that holds the club loop's currency balances (#963). 52 was
 * never used: the pull request that claimed it (#956) landed later as 55.
 */
export const CLUB_LOOP_SAVE_VERSION = 53;

/** First save with the personal derby camp and its earned library card. */
export const MICK_DERBY_SAVE_VERSION = 54;

/** First save format with starting club presets and tracked junior starts. */
export const ACADEMY_CLUB_SAVE_VERSION = 55;

/** First save format with the club loop's missions and the scouts' count (#992). */
export const MISSIONS_SAVE_VERSION = 56;

/** First save format with the club loop's kit bag (#1006). */
export const GEAR_SAVE_VERSION = 57;

/** First save format with the club loop's named sponsors (#1017). */
export const SPONSORS_SAVE_VERSION = 58;

/** First save format with the club loop's supporter milestones and outreach markers (#984). */
export const SUPPORTERS_SAVE_VERSION = 59;

/** First save format with the boot deal in match income receipts (#1009). */
export const BOOT_DEAL_SAVE_VERSION = 60;

/** First save format whose facility coordinates use the expanded fixed grounds. */
export const FIXED_GROUNDS_SAVE_VERSION = 61;

/** First save format for head-to-head individual challenge rules. */
export const HEAD_TO_HEAD_CHALLENGE_SAVE_VERSION = 62;

/** The per-run deck pin is optional within this format. Older saves never acquire it. */
export const ROGUELITE_DECK_SAVE_VERSION = 62;

/** First save format with a permanent Champions Series score. */
export const CAREER_SCORE_SAVE_VERSION = 63;

/** First save format with the separate club decision mini missions (#1353). */
export const MINI_MISSIONS_SAVE_VERSION = 64;

/** First save format with sponsor renewals and the Protein camp record (#1308). */
export const ECONOMY_SINKS_SAVE_VERSION = 65;
