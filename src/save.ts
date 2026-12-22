export type ArtId = 'gravity' | 'chronos' | 'storm' | 'midas' | 'hole';
export const ORDER: ArtId[] = ['gravity', 'chronos', 'storm', 'midas', 'hole'];
export const LORE: Record<ArtId, { name: string; line: string; body: string; can: string[] }> = {
  gravity: { name: 'Gravity Crystal', line: 'Nothing needs to stay grounded.', body: 'It weighs nothing, and persuades its neighbours to agree.', can: ['Set the pull of the room', 'Stir a vortex', 'Drag, spin and throw what floats'] },
  chronos: { name: 'Chronos Watch', line: 'Every moment can be held.', body: 'The hands do not follow time. Time follows the hands.', can: ['Turn it back to rewind', 'Press the face to stop time', 'Slow it, or let it race'] },
  storm: { name: 'Storm Orb', line: 'All weather begins somewhere small.', body: 'Someone corked a thunderhead over the North Sea and forgot to label it.', can: ['Drag the cloud', 'Rain, snow, lightning', 'Walk a tornado across the table'] },
  midas: { name: 'The Golden Touch', line: 'Be careful what you reach for.', body: 'The inscription is worn, except for one word: enough.', can: ['Touch anything to gild it', 'Gold is heavy, and rings'] },
  hole: { name: 'The Black Hole', line: 'It is only hungry.', body: 'Keep away from the ink. Keep away from the page. Keep', can: ['Carry it', 'Feed it', 'Do not feed it too much'] },
};
export const COMBOS: Record<string, { name: string; line: string; hint: string }> = {
  'gravity+storm': { name: 'Weightless Weather', line: 'The rain forgets which way is down.', hint: 'Let it rain where nothing falls.' },
  'chronos+storm': { name: 'Held Lightning', line: 'A storm, stopped mid-sentence.', hint: 'Stop the clock while the sky is busy.' },
  'gravity+midas': { name: 'The Gilded Orrery', line: 'Gold remembers how planets move.', hint: 'Precious things, set turning.' },
  'chronos+hole': { name: 'What Was Taken', line: 'It gives everything back, in order.', hint: 'Even hunger can be rewound.' },
  'midas+storm': { name: 'A Shower of Gold', line: 'Danaë would have known this rain.', hint: 'Lend the cloud your touch.' },
};
export const SECRETS: Record<string, { name: string; hint: string }> = {
  dark: { name: 'The Chart Beneath', hint: 'The table was drawn on once. It is shy of candlelight.' }, bell: { name: 'The Caller', hint: 'Three rings, and someone always comes.' }, melody: { name: 'Glass Harmonica', hint: 'Three glasses, low to high.' }, held: { name: 'The Held Breath', hint: 'Strike the last blow in a second that never ends.' }, other: { name: 'The Other Ice', hint: 'Ice that has been unbroken is not the same ice.' }, solar: { name: 'A Small Solar System', hint: 'Five things circling one stone.' }, gold: { name: 'The Miser’s Chest', hint: 'Gild ten things. Greed is noticed.' }, chaos: { name: 'An Empty Table', hint: 'Clear it all. Every last loose thing.' }, book: { name: 'A Note in the Margin', hint: 'Someone reads here. Touch a book.' },
};
interface Save { disc: Partial<Record<ArtId, number>>; combos: Record<string, number>; secrets: Record<string, number>; uses: Partial<Record<ArtId, number>>; ice: number; touches: number; vol: { music: number; room: number; fx: number }; sound: boolean; calm: boolean | null; met: boolean }
const KEY = 'frozen-wonders', blank = (): Save => ({ disc: {}, combos: {}, secrets: {}, uses: {}, ice: 0, touches: 0, vol: { music: 0.8, room: 0.8, fx: 0.9 }, sound: true, calm: null, met: false });
export const save: Save = blank(); try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* private mode */ }
let tm = 0; export const keep = () => { clearTimeout(tm); tm = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* full or blocked */ } }, 250); };
export const forget = () => { const { vol, sound, calm } = save; Object.assign(save, blank(), { vol, sound, calm }); keep(); };
