// Teams, characters and powers. Stats: pow = damage, spd = running, cat = catching, hp = health.
export const POWERS = {
  comet:    { name: 'Comet Drive',     how: 'Burns straight through everyone in its path.', color: '#ff6a2b', sp: 25, dmg: 21, pierce: 1, dodge: 'run' },
  giant:    { name: 'Boulder Buster',  how: 'The ball swells up. It cannot be caught, so run.', color: '#c98f45', sp: 10.5, dmg: 24, pierce: 1, r: 1.05, nocatch: 1, dodge: 'run' },
  zigzag:   { name: 'Zigzag Volt',     how: 'Cuts left and right like lightning.', color: '#ffe23a', sp: 20, dmg: 21, dodge: 'jump' },
  curve:    { name: 'Banana Blast',    how: 'Swings out wide, then hooks back in.', color: '#ffd23f', sp: 19, dmg: 22, dodge: 'jump' },
  skip:     { name: 'Samba Skip',      how: 'Hops over the floor and lands at your feet.', color: '#ff5aa5', sp: 15, dmg: 22, dodge: 'jump' },
  wave:     { name: 'Tidal Surf',      how: 'Rides up and down like a wave through everyone.', color: '#35c4f0', kind: 'surf', sp: 13, dmg: 19, pierce: 1, dodge: 'jump' },
  mirage:   { name: 'Mirage Trio',     how: 'Three balls, one real. Only the real one has a shadow.', color: '#f7d36b', sp: 16, dmg: 23, dodge: 'duck' },
  burrow:   { name: 'Scarab Dig',      how: 'Tunnels under the court and erupts below you.', color: '#d59b4f', sp: 7.6, dmg: 24, nocatch: 1, dodge: 'run' },
  twister:  { name: 'Pharaoh Twister', how: 'Hurls its victim sky-high. The landing hurts too.', color: '#e6bf7b', sp: 13, dmg: 15, r: .7, dodge: 'run' },
  freeze:   { name: 'Deep Freeze',     how: 'Freezes the target and anyone close by.', color: '#9fe8ff', sp: 17, dmg: 16, dodge: 'duck' },
  meteor:   { name: 'Avalanche Drop',  how: 'Flies out of sight, then falls. Watch the shadow.', color: '#dff6ff', kind: 'drop', wait: .95, sp: 22, dmg: 25, r: .6, dodge: 'run' },
  vanish:   { name: 'Aurora Veil',     how: 'Turns invisible halfway. Watch the shadow.', color: '#7dffb8', sp: 16, dmg: 23, dodge: 'duck' },
  boomerang:{ name: 'Brooklyn Return', how: 'Passes through, then hits again on the way home.', color: '#ff8a3c', sp: 17, dmg: 19, pierce: 1, dodge: 'duck' },
  ricochet: { bounce: 1, name: 'Pinball Riot',    how: 'Bounces from one victim to the next.', color: '#ff4fd8', sp: 18, dmg: 15, dodge: 'duck' },
  homing:   { name: 'Sticky Fastball', how: 'Follows you wherever you run.', color: '#ff3b3b', sp: 11, dmg: 21, dodge: 'duck' },
  blackhole:{ name: 'Black Hole',      how: 'A slow ball that pulls you towards it.', color: '#a06bff', kind: 'pull', sp: 8.5, dmg: 23, r: .5, dodge: 'run' },
  stopgo:   { name: 'Time Stop',       how: 'Halts in mid-air, takes aim again, then fires.', color: '#7df9e0', sp: 15, dmg: 23, dodge: 'duck' },
  warp:     { name: 'Wormhole',        how: 'Enters one portal and leaves another beside you.', color: '#5a8cff', sp: 17, dmg: 23, dodge: 'duck' },
  // kind says how the ball behaves: see special() in sim.js
  phoenix:  { name: 'Phoenix Dive',    how: 'Climbs high, then dives at you.', color: '#ff7a1f', kind: 'dive', sp: 18, dmg: 23, dodge: 'run' },
  quake:    { name: 'Sumo Roller',     how: 'Skims along the floor. Only a jump clears it.', color: '#ffb14a', kind: 'roll', sp: 17, dmg: 21, dodge: 'jump' },
  thunder:  { name: 'Thunder Blink',   how: 'Blinks in and out on its way to you.', color: '#fff04a', kind: 'blink', sp: 13, dmg: 22, dodge: 'jump' },
  overhead: { name: 'Overhead Fiesta', how: 'A bicycle kick that sends out three balls.', color: '#58e08a', kind: 'fan', n: 3, sp: 17, dmg: 21, dodge: 'duck' },
  fireworks:{ name: 'Carnival Split',  how: 'One ball until the last moment, then three.', color: '#ff7ad0', kind: 'split', n: 3, sp: 17, dmg: 21, dodge: 'duck' },
  serpent:  { name: 'Sea Serpent',     how: 'Snakes from side to side through the team.', color: '#2fd0d8', kind: 'serpent', sp: 14, dmg: 20, r: .45, pierce: 1, dodge: 'jump' },
  petrify:  { name: 'Gaze of Stone',   how: 'A stone ball. Whoever it hits turns to stone.', color: '#e8c04a', sp: 21, dmg: 17, dodge: 'duck' },
  pyramid:  { name: 'Pyramid Lob',     how: 'A towering lob that drops on your head.', color: '#ffcf6a', kind: 'lob', sp: 18, dmg: 25, r: .5, dodge: 'run' },
  sunray:   { name: 'Sunbeam',         how: 'Hangs for a moment, then flashes across.', color: '#ffe27a', kind: 'charge', sp: 28, dmg: 22, dodge: 'duck' },
  lances:   { name: 'Valkyrie Lances', how: 'Three icy balls, one for each rival.', color: '#8fe4ff', kind: 'lances', n: 3, sp: 19, dmg: 17, dodge: 'duck' },
  bear:     { name: 'Bear Paw',        how: 'A heavy ball that shoves you to the back line.', color: '#c9a27a', sp: 17, dmg: 22, r: .5, pierce: 1, push: 15, dodge: 'duck' },
  moons:    { name: 'Twin Moons',      how: 'Two balls curve in from both sides.', color: '#b7c8ff', kind: 'moons', n: 2, sp: 16, dmg: 21, dodge: 'jump' },
  slam:     { name: 'Crossover',       how: 'Fakes one player, then cuts to another.', color: '#ff6a3c', kind: 'switch', sp: 19, dmg: 24, dodge: 'duck' },
  cyclone:  { name: 'Neon Cyclone',    how: 'Circles its target, closer and closer.', color: '#ff4fd8', kind: 'spiral', sp: 18, dmg: 20, dodge: 'duck' },
  wrecker:  { name: 'Bank Shot',       how: 'Bounces off the side and hits from an angle.', color: '#ff5a3c', kind: 'bank', sp: 20, dmg: 24, dodge: 'duck' },
  supernova:{ name: 'Supernova Drive', how: 'Starts slow and keeps getting faster.', color: '#c77bff', kind: 'accel', sp: 7, dmg: 24, dodge: 'duck' },
  swarm:    { name: 'Echo Shot',       how: 'A second ball hides right behind the first.', color: '#7df9e0', kind: 'echo', n: 2, sp: 18, dmg: 21, dodge: 'jump' },
  gravity:  { name: 'Zero Gravity',    how: 'Floats over your head, then strikes from behind.', color: '#8f7bff', kind: 'behind', sp: 17, dmg: 24, dodge: 'duck' },
  // one for each team, set up by the pass relay
  t_harbor: { name: 'Thousand Suns',   how: 'A burning ball that speeds up through everyone.', color: '#ff5a2a', team: 1, kind: 'accel', sp: 10, dmg: 26, r: .7, pierce: 1, nocatch: 1, dodge: 'run' },
  t_rio:    { name: 'Carnival of Light', how: 'One ball that splits into five.', color: '#ffd23f', team: 1, kind: 'split', n: 5, sp: 18, dmg: 23, nocatch: 1, dodge: 'duck' },
  t_giza:   { name: 'Judgment of Ra',  how: 'Hangs in the air, then tears across the court.', color: '#ffd76a', team: 1, kind: 'charge', sp: 30, dmg: 26, r: .7, pierce: 1, nocatch: 1, dodge: 'run' },
  t_frost:  { name: 'Ragnarok Zero',   how: 'Dives from the sky and freezes who it hits.', color: '#7fd8ff', team: 1, kind: 'dive', chill: 1, sp: 20, dmg: 25, r: .6, nocatch: 1, dodge: 'run' },
  t_boom:   { name: 'Grand Slam',      how: 'Bounces from rival to rival until all are hit.', color: '#ff8a3c', team: 1, bounce: 1, sp: 21, dmg: 20, nocatch: 1, dodge: 'duck' },
  t_lunar:  { name: 'Total Eclipse',   how: 'Completely invisible. Only its shadow shows.', color: '#a06bff', team: 1, kind: 'unseen', sp: 17, dmg: 27, nocatch: 1, dodge: 'duck' },
};
// build: m, f or b (heavyweight). h = height. Skin follows the country each player comes from.
// powers: [thrown from a run, thrown from a jump]
const c = (id, name, from, [run, jump], build, hair, [pow, spd, cat, hp], skin, hairCol, iris, gear, h = 1) => ({ id, name, from, power: run, run, jump, build, hair, pow, spd, cat, hp, skin, hairCol, iris, gear, h });
const o = (build, hair, skin, hairCol) => ({ build, hair, skin, hairCol });
export const TEAMS = [
  { id: 'harbor', name: 'Harbor High', place: 'Yokohama, Japan', venue: 'school', shirt: '#e8412c', trim: '#ffffff', shorts: '#26305e', players: [
    c('riko', 'Riko', 'Japan', ['comet', 'phoenix'], 'm', 'spiky', [1.05, 1, 1, 82], '#f9dcc3', '#2b2126', '#a8502a', '#ffd23f'),
    c('goro', 'Goro', 'Japan', ['giant', 'quake'], 'b', 'buzz', [1.15, .88, .95, 98], '#f1c9a6', '#1f1a1e', '#4a3428', '#ffd23f', 1.06),
    c('zip', 'Zip', 'Japan', ['zigzag', 'thunder'], 'm', 'swept', [.95, 1.15, 1, 72], '#fbe2cb', '#f2b632', '#c98a1e', '#26305e', .95)], outs: [o('m', 'short', '#f6d3b6', '#241c20'), o('f', 'bob', '#fbe0c9', '#33262a'), o('f', 'ponytail', '#f4cfae', '#2a2024')] },
  { id: 'rio', name: 'Rio Rollers', place: 'Rio de Janeiro, Brazil', venue: 'beach', shirt: '#ffd02e', trim: '#1f9e57', shorts: '#2456c9', players: [
    c('caio', 'Caio', 'Brazil', ['curve', 'overhead'], 'm', 'curly', [1.08, 1.06, 1.05, 90], '#8a5a3c', '#241712', '#5a3822', '#1f9e57'),
    c('bia', 'Bia', 'Brazil', ['skip', 'fireworks'], 'f', 'curlytail', [1.03, 1.12, 1.05, 86], '#c69068', '#3f2618', '#7a4a24', '#ff5aa5', .95),
    c('duda', 'Duda', 'Brazil', ['wave', 'serpent'], 'f', 'wavy', [1.08, 1.02, 1.05, 92], '#f1cbaa', '#7a4a2a', '#3f8a5a', '#2ba6b8')], outs: [o('m', 'fade', '#6b4430', '#1c1412'), o('f', 'ponytail', '#dcb088', '#4a2e1e'), o('m', 'short', '#b07c55', '#2a1c16')] },
  { id: 'giza', name: 'Giza Kings', place: 'Giza, Egypt', venue: 'desert', shirt: '#2b8a8f', trim: '#ffd76a', shorts: '#f3ead8', players: [
    c('nour', 'Nour', 'Egypt', ['petrify', 'mirage'], 'f', 'straight', [1, 1.06, 1.08, 82], '#dbae86', '#1f1716', '#6b4a24', '#e8c04a', .97),
    c('omar', 'Omar', 'Egypt', ['burrow', 'pyramid'], 'm', 'shortbeard', [1.05, 1.02, 1.03, 88], '#c18d63', '#1f1716', '#4a3220', '#e8c04a', 1.03),
    c('sefu', 'Sefu', 'Egypt', ['twister', 'sunray'], 'm', 'fade', [1.1, .98, 1.03, 92], '#a9754e', '#1a1312', '#4a3220', '#e8c04a', 1.05)], outs: [o('m', 'short', '#cf9d74', '#221918'), o('f', 'wavy', '#d8aa82', '#2c1e1a'), o('m', 'shortbeard', '#b98458', '#1f1716')] },
  { id: 'frost', name: 'Reykjavik Frost', place: 'Reykjavik, Iceland', venue: 'ice', shirt: '#3b6fe0', trim: '#ffffff', shorts: '#1f3a86', players: [
    c('freyja', 'Freyja', 'Iceland', ['freeze', 'lances'], 'f', 'braids', [.98, 1.05, 1.08, 80], '#ffe9de', '#f1d07c', '#4a9be0', '#9fe8ff'),
    c('bjorn', 'Bjorn', 'Iceland', ['bear', 'meteor'], 'b', 'viking', [1.12, .9, 1, 104], '#fde0d1', '#b8582a', '#3f8a6a', '#c9d2de', 1.1),
    c('ylfa', 'Ylfa', 'Iceland', ['vanish', 'moons'], 'f', 'bob', [1, 1.12, 1.05, 78], '#ffece3', '#efe2c4', '#5ab0b8', '#e8412c', .95)], outs: [o('m', 'short', '#ffe6da', '#d9b06a'), o('m', 'swept', '#fde2d4', '#8a5a34'), o('f', 'ponytail', '#ffe9df', '#e8c67a')] },
  { id: 'boom', name: 'Brooklyn Boomers', place: 'New York, USA', venue: 'city', shirt: '#2a2a34', trim: '#ff8a3c', shorts: '#ff8a3c', players: [
    c('dex', 'Dex', 'USA', ['boomerang', 'slam'], 'm', 'cap', [1.02, 1.06, 1.02, 80], '#7a4f37', '#1c1412', '#4a2e1c', '#ff4a3c', 1.02),
    c('maya', 'Maya', 'USA', ['ricochet', 'cyclone'], 'f', 'buns', [.98, 1.12, 1.04, 74], '#e6b892', '#c43a86', '#7a4a2a', '#7df9e0', .95),
    c('lou', 'Big Lou', 'USA', ['homing', 'wrecker'], 'b', 'pompadour', [1.1, .9, 1, 98], '#fde0cf', '#4a2c1c', '#3f7fb8', '#ff4a3c', 1.08)], outs: [o('m', 'swept', '#ffe5d8', '#a8703c'), o('m', 'fade', '#5f3d2b', '#171110'), o('f', 'wavy', '#fbdcc9', '#8a4a2a')] },
  { id: 'lunar', name: 'Lunar All-Stars', place: 'The Moon', venue: 'moon', shirt: '#f1effb', trim: '#7d5cff', shorts: '#4a3aa8', players: [
    c('nova', 'Nova', 'Italy', ['supernova', 'blackhole'], 'f', 'ponytail', [1, 1.06, 1.05, 82], '#fadcc6', '#3a2220', '#7d5cff', '#7df9e0', 1),
    c('orbit', 'Orbit', 'India', ['swarm', 'stopgo'], 'm', 'visor', [1.02, 1, 1.08, 86], '#b98259', '#1c1518', '#4a3020', '#7df9e0', 1.02),
    c('zero', 'Zero', 'Germany', ['warp', 'gravity'], 'm', 'wild', [1.08, 1.08, 1.05, 88], '#ffe8dc', '#eceef6', '#5a8cff', '#7d5cff', 1.06)], outs: [o('f', 'bob', '#ffe9de', '#d8a860'), o('m', 'fade', '#5c3a28', '#171110'), o('m', 'short', '#fde2d2', '#5a3a26')] },
];
/** What each side wears. The second side changes into its shorts colour when both would match. */
export const kitsFor = (a, b) => { const k = [a, b].map(id => { const t = TEAM[id]; return { id, shirt: t.shirt, trim: t.trim, shorts: t.shorts }; }); if (a === b) Object.assign(k[1], { id: b + '2', shirt: k[1].shorts, shorts: k[1].shirt }); return k; };
export const CHARS = Object.fromEntries(TEAMS.flatMap(t => t.players.map(p => [p.id, { ...p, team: t.id }])));
export const TEAM = Object.fromEntries(TEAMS.map(t => [t.id, t]));
