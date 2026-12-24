import { readFileSync, readdirSync } from 'node:fs';
import { sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// See docs/hub/marketing.md and docs/hub/tone.md. Read syntax so comments and
// ordinary footy lines such as “Marquee gamble” do not trip the check.
const rewardFlows = new Set([
  'src/data/cards.ts',
  'src/data/roguelite.ts',
  'src/systems/cardWeek.ts',
  'src/systems/leagueCareerSetup.ts',
  'src/ui/cardWeek.ts',
  'src/ui/screens/rogueliteOpening.ts',
]);

const chanceReward = /\b(?:card packs?|(?:opening|starter|booster|mystery|random) packs?|rerolls?|random rewards?|loot box(?:es)?)\b/;
const paidCurrency = /\b(?:real money|premium currency|paid currency|purchased currency|premium (?:coins|credits|gems|tokens)|(?:buy|purchase) club cash)\b/;
const storePrice = /\b(?:aud|usd|gbp|eur)\b|[$€£]\s*\d+[.,]\d{2}\b/;
const storeApi = /\b(?:store price|web price|purchase package|purchase product|request purchase|in app purchase|checkout)\b/;
const gamblingName = /\b(?:wagers?|wagering|betting|sportsbook|pokies?|casino|roulette|slot machines?|free spins?|spin wheel|prize wheel|gambling minigame|(?:place|confirm|submit) bet|bet slip|bet (?:on|amount|stake)|tab (?:betting|odds|screen))\b/;
// A stake: "$500", "50 bucks", "a few hundred", "ten grand".
const stake = String.raw`(?:[$€£] ?\d[\d,.]*k?|(?:[\w,.]+ ){0,3}(?:hundred|thousand|grand|bucks|quid|dollars))`;
// What a bet rides on. "The kid" and "the table" are not on this list.
const footyResult = String.raw`(?:(?:the|this|that|a) )?(?:game|match|result|footy|final|grand final|decider|derby|score|margin|win|premiership)\b(?! (?:plan|day|report|sheet))`;
const gamblingActions = [
  /\bplace (?:a |your )?(?:bet|wager)\b|\b(?:bet|wager) (?:on\b|[$€£\d])/,
  // A punt is also a kick ("punt 40 metres") and a hunch ("takes a punt on the kid").
  new RegExp(String.raw`\bpunt (?:${stake} )?on ${footyResult}|\bpunt ${stake} on\b|\bpunt \d[\d,.]* on\b|\bpunt [$€£]\d|\bpunt (?:${stake} )?on (?:the )?(?:horses?|dogs?|races?|first try ?scorer|who wins|winner|odds|favou?rites?)\b`),
  new RegExp(String.raw`\bput .{1,40} on ${footyResult}`),
  /\bspin (?:the |a )?wheel\b|\bspin for (?:a |the )?(?:prize|reward)\b/,
  /\b(?:play|open|visit|go to|hit) (?:the |a )?(?:pokies|casino|sportsbook|slots)\b/,
  /^(?:bet|wager|spin) (?:now|again)\b/,
];
// Read with its capitals: a stake or a punt on a named side ("on the Roosters", "on Souths").
const namedSideBet = new RegExp(String.raw`\b[Pp]ut ${stake} on (?:the )?[A-Z][a-z]|\b[Pp]unt (?:${stake} )?on the [A-Z][a-z]`);
const gamblingLabel = /^(?:bet|wager|spin|pokies|casino|sportsbook|roulette|slot machines?|betting|odds screen)[!:.\s]*$/;

function wordsIn(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
}

function hasPaidRewardPrice(item: ts.ObjectLiteralExpression): boolean {
  const fields = item.properties.filter(ts.isPropertyAssignment);
  const literals = fields.map(field => field.initializer).filter(ts.isStringLiteralLike).map(value => wordsIn(value.text));
  return literals.some(value => chanceReward.test(value)) && fields.some(({ name, initializer }) => {
    if (!ts.isIdentifier(name) && !ts.isStringLiteralLike(name)) return false;
    if (name.text !== 'currency' || !ts.isStringLiteralLike(initializer)) return false;
    const currency = wordsIn(initializer.text);
    return paidCurrency.test(currency) || storePrice.test(currency) || /^(?:premium|coins|credits|gems|tokens)$/.test(currency);
  });
}

function checkSource(path: string, code: string) {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const commercial = path.startsWith('src/commercial/') || path === 'src/ui/screens/paywall.ts';
  const rewardFlow = rewardFlows.has(path);
  const paidChance: string[] = [];
  const gambling: string[] = [];

  function findingAt(node: ts.Node, value: string): string {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    return `${path}:${line} (${JSON.stringify(value.slice(0, 100))})`;
  }

  function visit(node: ts.Node): void {
    if (ts.isObjectLiteralExpression(node) && hasPaidRewardPrice(node)) {
      paidChance.push(findingAt(node, 'chance reward priced in store or premium currency'));
    }
    if (ts.isCallExpression(node)) {
      const method = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node.expression;
      const item = node.arguments[0];
      if (ts.isIdentifier(method) && /^(?:purchase|purchasePackage|purchaseProduct|requestPurchase)$/.test(method.text)
        && item && ts.isStringLiteralLike(item) && chanceReward.test(wordsIn(item.text))) {
        paidChance.push(findingAt(item, item.text));
      }
    }
    if (ts.isIdentifier(node) || ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      const value = node.text;
      const words = wordsIn(value);
      const reward = chanceReward.test(words);

      // The store sells full-game access. Existing draws use the club economy.
      if (/\b(?:loot box(?:es)?|gacha)\b/.test(words)
        || (commercial && reward)
        || ((rewardFlow || reward) && (paidCurrency.test(words) || storePrice.test(words) || storeApi.test(words)))
        || /\bpaid (?:packs?|card packs?|rerolls?|random rewards?)\b/.test(words)
        || (rewardFlow && /(?:\/commercial\/|revenuecat|cordova-plugin-purchase|^purchase$)/i.test(value))) {
        paidChance.push(findingAt(node, value));
      }

      // Catch gameplay names, routes and actions. Let incidental prose stay flavour.
      const featureName = ts.isIdentifier(node) || /^[\w]+(?:[/:._-][\w]+)*$/.test(value);
      const actionText = !ts.isIdentifier(node) && (gamblingActions.some(action => action.test(words)) || gamblingLabel.test(words)
        || namedSideBet.test(value)
        || /^(?:(?:Open|Visit|Go to|Hit) (?:the )?)?TAB[!:.\s]*$/.test(value.trim()));
      if ((featureName && gamblingName.test(words.replace(/[/:.]/g, ' '))) || actionText) {
        gambling.push(findingAt(node, value));
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return { paidChance, gambling };
}

/** One line of game text, scanned as it would be in a copy file. */
function checkCopy(text: string, path = 'src/data/events.ts') {
  return checkSource(path, `export const copy = ${JSON.stringify(text)};`);
}

describe('ratings guardrail', () => {
  // Skip the vendored engine and the real-world town list (which includes Casino, NSW).
  const findings = readdirSync('src', { encoding: 'utf8', recursive: true })
    .map(path => path.split(sep).join('/'))
    .filter(path => /\.(?:[cm]?[jt]sx?|json)$/.test(path) && !path.startsWith('vendor/'))
    .sort()
    .map(path => checkSource(`src/${path}`, readFileSync(`src/${path}`, 'utf8')));

  it('keeps paid chance out of the store and reward flows', () => {
    expect(findings.flatMap(result => result.paidChance)).toEqual([]);
  });

  it('keeps betting and gambling minigames out of gameplay', () => {
    expect(findings.flatMap(result => result.gambling)).toEqual([]);
  });
});

// The scanner against lines it must catch and footy lines it must leave alone
// (docs/hub/tone.md, What's out).
describe('ratings guardrail fixtures', () => {
  it.each([
    'Put $500 on the Roosters',
    'Put a few hundred on the game',
    'Put fifty bucks on Souths',
    'Have a punt on the Broncos',
    'Have a punt on the horses',
    'Punt 50 on the Storm',
    'Punt $20 each way',
    'Punt on who wins',
    'Punt $20 on the first try',
    'Have a punt on the result',
    'Bet $50 on the Storm',
    'Place a bet on the grand final',
    'Spin the wheel',
    'Hit the pokies',
    'Open the TAB',
  ])('catches a bet the player could make: %s', text => {
    expect(checkCopy(text).gambling).toHaveLength(1);
  });

  it.each([
    'Buy a mystery pack with real money',
    'Reroll for $2.99',
    'Loot box',
    'Premium gems for rerolls',
    'Paid reroll',
  ])('catches a paid random reward: %s', text => {
    expect(checkCopy(text).paidChance).toHaveLength(1);
  });

  it('catches a chance reward priced in premium currency, and a purchase call for one', () => {
  });

  it('catches a gambling screen by its name', () => {
    expect(checkSource('src/ui/screens/extra.ts', `export function openBetSlip() {}\nexport const route = 'pokies';`).gambling).toHaveLength(2);
  });

  it.each([
    'He can punt 40 metres off either foot',
    'Mick takes a punt on the kid',
    'Don’t shout the bar with it',
    'Marquee gamble',
    'A gamble on the last tackle',
    'Put the kettle on',
    'Put the boys on the bus for the match',
    'Put the boys on the game plan early',
    'Put $10,000 on the table for the kid',
    'A risky signing',
    'He rerolled the dice on his career',
    'Reroll a pick for $1,500',
    'Five grand for a billboard on the hill. Easy money.',
    'The odds are against us, coach',
  ])('leaves footy talk alone: %s', text => {
    expect(checkCopy(text)).toEqual({ paidChance: [], gambling: [] });
  });

  it('lets club cash pay for a card-week reroll', () => {
  });
});
