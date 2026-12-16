// Cards that TCGdex has no entry for: some promos, One Piece and Riftbound. Each line is a public TCGplayer product whose photo shows that print.
// A match needs the same game, number, name and version. Without a version in the name, only the plain print counts.
import { plain } from './cards'
const LIST: [number, 'pokemon' | 'one_piece' | 'riftbound', string, string, string?][] = [
  [202638, 'pokemon', '177a/168', 'Rayquaza GX'], [187219, 'pokemon', '012', 'Pikachu', '10th anniversary'], [240133, 'pokemon', '015/097', 'Flygon', 'winner'],
  [685438, 'one_piece', 'OP15-086', 'Nami'], [685439, 'one_piece', 'OP15-086', 'Nami', 'alternate art'], [672804, 'one_piece', 'EB03-053', 'Nami'], [672805, 'one_piece', 'EB03-053', 'Nami', 'alternate art'], [672827, 'one_piece', 'EB03-053', 'Nami', 'sp'], [653392, 'one_piece', 'PRB02-012', 'Nami'], [653393, 'one_piece', 'PRB02-012', 'Nami', 'alternate art'],
  [685333, 'one_piece', 'EB04-061', 'Monkey D Luffy'], [685334, 'one_piece', 'EB04-061', 'Monkey D Luffy', 'alternate art'], [710857, 'one_piece', 'EB04-061', 'Monkey D Luffy', 'sp'], [685410, 'one_piece', 'OP15-061', 'Ohm'], [685411, 'one_piece', 'OP15-061', 'Ohm', 'alternate art'], [671398, 'one_piece', 'OP14-061', 'Vergo'], [670251, 'one_piece', 'OP14-061', 'Vergo', 'alternate art'],
  [672771, 'one_piece', 'EB03-026', 'Boa Hancock'], [672772, 'one_piece', 'EB03-026', 'Boa Hancock', 'alternate art'], [672823, 'one_piece', 'EB03-026', 'Boa Hancock', 'sp'], [668333, 'one_piece', 'OP14-041', 'Boa Hancock'], [668335, 'one_piece', 'OP14-041', 'Boa Hancock', 'alternate art'], [724620, 'one_piece', 'OP14-041', 'Boa Hancock', 'heroine leader'], [668420, 'one_piece', 'EB04-041', 'Stealth Black'],
  [732996, 'one_piece', 'OP18-084', 'Saint Gunko'], [735164, 'one_piece', 'OP18-084', 'Saint Gunko', 'alternate art'], [735253, 'one_piece', 'OP18-084', 'Saint Gunko', 'sp'], [695756, 'one_piece', 'OP16-119', 'Marshall D Teach'], [695757, 'one_piece', 'OP16-119', 'Marshall D Teach', 'alternate art'], [633093, 'one_piece', 'ST27-005', 'Marshall D Teach'], [707128, 'one_piece', 'ST27-005', 'Marshall D Teach', 'sp'],
  [694640, 'one_piece', 'OP16-098', 'Yamato'], [694641, 'one_piece', 'OP16-098', 'Yamato', 'alternate art'], [708067, 'one_piece', 'OP16-098', 'Yamato', 'sp'],
  [722344, 'riftbound', '141/167', 'Ziggs, Hexplosives Expert'], [722345, 'riftbound', '169/167', 'Ziggs, Hexplosives Expert', 'overnumbered'], [724656, 'riftbound', '169*/167', 'Ziggs, Hexplosives Expert', 'signature'],
]
const key = (s: string) => plain(s).replace(/[^\p{L}\d]/gu, ''), num = (s: string) => plain(s).replace(/\s/g, '').replace(/\b0+(?=\d)/g, '')
export function productOf(c: { game?: string; name: string; number: string }): number | undefined {
  if (!c.name || !c.number) return undefined; const name = key(c.name.replace(/\([^)]*\)/g, ' ')), version = [...c.name.matchAll(/\(([^)]*)\)/g)].map(m => plain(m[1]).trim()).filter(t => key(t) !== key(c.number)).join(' ')
  return LIST.find(([, g, n, x, v]) => g === (c.game || 'pokemon') && num(n) === num(c.number) && key(x) === name && (v ?? '') === version)?.[0]
}
