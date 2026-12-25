// Emojis personnalises Supermacy issus de la collection emoji.gg (emojis/).
// Uploades comme application emojis Discord — ne pas modifier les IDs a la main.
// La resolution est dynamique par bot (application emojis synchronises sur chaque bot).
const { resolveEmojiMarkup } = require('../lib/emoji-context');

const RAW = {
  emoji: {
  text: "<:blurplecodebracketsicon:1585761045514031175>",
  math: "<:blurplepuzzlepieceicon:1585761048047259880>",
  fun: "<:blurplegamepadicon:1585761050534613082>",
  utility: "<:blurplecompassicon:1585761053004931174>",
  moderation: "<:modshield:1585761055320183014>",
  roles: "<:blurplecrownicon:1585761057656545361>",
  economy: "<:economy:1585760988223901866>",
  general: "<:blurplesparklesicon:1585761059912814735>",
  sparkles: "<:blurplesparklesicon:1585761059912814735>",
  warning: "<:blurplewarningtriangleicon:1585761062333194341>",
  error: "<a:red_alert:1585761065449554141>",
  info: "<:blurpleinformationcircleicon:1585761067689312346>",
  help: "<:fev_help:1585761070386249938>",
  home: "<:back:1585761073607213077>",
  random: "<:giveaway:1585761076190904332>",
  rocket: "<:blurplerocketicon:1585761078544179376>",
  online: "<:activ:1585761080557309967>",
  offline: "<:disactiv:1585761083468292099>",
  ping: "<:blurplelightningbolticon:1585761085733081091>",
  members: "<:person:1585761088388079748>",
  server: "<:blurplediscordlogoicon:1585761344479559741>",
  link: "<:crimsonlinkchainicon:1585761090959052830>",
  folder: "<:crimsonfoldericon:1585761109778894969>",
  clipboard: "<:crimsonclipboardicon:1585761111917989902>",
  stats: "<:stats_icon_white:1585761093199069275>",
  check: "<:tepki_dogru:1585761095879106661>",
  cross: "<:tepki_hayir:1585761100488769628>",
  vote: "<:ticket:1585761102426415178>",
  speech: "<:blurplespeechbubblesicon:1585761104632619019>",
  rules: "<:fev_rules:1585761107203858494>",
  clap: "<:tepki_kutlama:1585761115000807545>",
  lock: "<:fev_rules:1585761107203858494>",
  unlock: "<:back:1585761073607213077>",
  renew: "<:blurplerocketicon:1585761078544179376>",
  derank: "<:blurplecrownicon:1585761057656545361>",
  settings: "<:blurplepuzzlepieceicon:1585761048047259880>",
  stream: "<:activ:1585761080557309967>",
  search: "<:blurplecompassicon:1585761053004931174>",
  crown: "<:blurplecrownicon:1585761057656545361>",
  },
  random: [
  "<:clyde_happy:1585761117337165874>",
  "<:clyde_cool:1585761119627386962>",
  "<:clyde_love:1585761122508607618>",
  "<:clyde_wink:1585761125033709658>",
  "<:clyde_shocked:1585761127634042951>",
  "<:clyde_thinking:1585761129932521603>",
  "<:clyde_zzz:1585761132268752937>",
  "<:clyde_bot:1585761134529618062>",
  "<:clyde_terminal:1585761136865706121>",
  "<a:toshi_excited:1585761139520970892>",
  "<a:toshi_locked_in:1585761142674825358>",
  "<a:toshi_terrific:1585761145669558295>",
  "<a:toshi_cuddle_coupon:1585761149297893376>",
  "<a:toshi_deadpan:1585761152002957405>",
  "<a:toshi_oh_dear:1585761154565673021>",
  "<:tepki_kahkaha:1585761157107679243>",
  "<:tepki_kalp_goz:1585761159842369709>",
  "<:tepki_kutlama:1585761115000807545>",
  "<:tepki_havali:1585761165315809280>",
  "<:tepki_sasirma:1585761167882592426>",
  "<:tepki_gulumseme:1585761162090516604>",
  "<:tepki_dogru:1585761095879106661>",
  "<:tepki_hayir:1585761100488769628>",
  "<:cat_seal:1585761175478476891>",
  "<:happy_cat:1585761178100043898>",
  "<:slay:1585761182093152448>",
  "<a:dance:1585761185696055326>",
  "<:inlove:1585761187675639929>",
  "<a:pinkheart:1585761191480004719>",
  "<:clover:1585761195367862384>",
  "<a:red_fire:1585761197469470894>",
  "<:verified_green:1585761199688122528>",
  ],
  urls: {
  text: "https://cdn.discordapp.com/emojis/1585761045514031175.png",
  math: "https://cdn.discordapp.com/emojis/1585761048047259880.png",
  fun: "https://cdn.discordapp.com/emojis/1585761050534613082.png",
  utility: "https://cdn.discordapp.com/emojis/1585761053004931174.png",
  moderation: "https://cdn.discordapp.com/emojis/1585761055320183014.png",
  roles: "https://cdn.discordapp.com/emojis/1585761057656545361.png",
  economy: "https://cdn.discordapp.com/emojis/1585760988223901866.png",
  general: "https://cdn.discordapp.com/emojis/1585761059912814735.png",
  sparkles: "https://cdn.discordapp.com/emojis/1585761059912814735.png",
  warning: "https://cdn.discordapp.com/emojis/1585761062333194341.png",
  error: "https://cdn.discordapp.com/emojis/1585761065449554141.gif",
  info: "https://cdn.discordapp.com/emojis/1585761067689312346.png",
  help: "https://cdn.discordapp.com/emojis/1585761070386249938.png",
  home: "https://cdn.discordapp.com/emojis/1585761073607213077.png",
  random: "https://cdn.discordapp.com/emojis/1585761076190904332.png",
  rocket: "https://cdn.discordapp.com/emojis/1585761078544179376.png",
  online: "https://cdn.discordapp.com/emojis/1585761080557309967.png",
  offline: "https://cdn.discordapp.com/emojis/1585761083468292099.png",
  ping: "https://cdn.discordapp.com/emojis/1585761085733081091.png",
  members: "https://cdn.discordapp.com/emojis/1585761088388079748.png",
  server: "https://cdn.discordapp.com/emojis/1585761344479559741.png",
  link: "https://cdn.discordapp.com/emojis/1585761090959052830.png",
  folder: "https://cdn.discordapp.com/emojis/1585761109778894969.png",
  clipboard: "https://cdn.discordapp.com/emojis/1585761111917989902.png",
  stats: "https://cdn.discordapp.com/emojis/1585761093199069275.png",
  check: "https://cdn.discordapp.com/emojis/1585761095879106661.png",
  cross: "https://cdn.discordapp.com/emojis/1585761100488769628.png",
  vote: "https://cdn.discordapp.com/emojis/1585761102426415178.png",
  speech: "https://cdn.discordapp.com/emojis/1585761104632619019.png",
  rules: "https://cdn.discordapp.com/emojis/1585761107203858494.png",
  clap: "https://cdn.discordapp.com/emojis/1585761115000807545.png",
  lock: "https://cdn.discordapp.com/emojis/1585761107203858494.png",
  unlock: "https://cdn.discordapp.com/emojis/1585761073607213077.png",
  renew: "https://cdn.discordapp.com/emojis/1585761078544179376.png",
  derank: "https://cdn.discordapp.com/emojis/1585761057656545361.png",
  settings: "https://cdn.discordapp.com/emojis/1585761048047259880.png",
  stream: "https://cdn.discordapp.com/emojis/1585761080557309967.png",
  search: "https://cdn.discordapp.com/emojis/1585761053004931174.png",
  crown: "https://cdn.discordapp.com/emojis/1585761057656545361.png",
  },
};
const NAME_RE = /^<a?:([^:]+):[0-9]+>$/;
const NAME_BY_KEY = {};
for (const key of Object.keys(RAW.emoji)) {
  const match = NAME_RE.exec(RAW.emoji[key]);
  NAME_BY_KEY[key] = match ? match[1] : key;
}
const RANDOM_NAMES = RAW.random.map(function (markup) {
  const match = NAME_RE.exec(markup);
  return match ? match[1] : null;
});
const emoji = new Proxy(RAW.emoji, {
  get(target, prop, receiver) {
    if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(target, prop)) {
      return resolveEmojiMarkup(target[prop], NAME_BY_KEY[prop]);
    }
    return Reflect.get(target, prop, receiver);
  },
});
const random = new Proxy(RAW.random, {
  get(target, prop, receiver) {
    if (typeof prop === 'string' && prop !== '' && String(Number(prop)) === prop) {
      const index = Number(prop);
      if (Number.isInteger(index) && index >= 0 && index < target.length) {
        return resolveEmojiMarkup(target[index], RANDOM_NAMES[index]);
      }
    }
    return Reflect.get(target, prop, receiver);
  },
});
module.exports = { emoji, random, urls: RAW.urls };
