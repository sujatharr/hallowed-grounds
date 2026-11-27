import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Validates: Requirements 14.5

const NAMED_COLOURS = [
  'aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure', 'beige', 'bisque', 'black',
  'blanchedalmond', 'blue', 'blueviolet', 'brown', 'burlywood', 'cadetblue', 'chartreuse',
  'chocolate', 'coral', 'cornflowerblue', 'cornsilk', 'crimson', 'cyan', 'darkblue', 'darkcyan',
  'darkgoldenrod', 'darkgray', 'darkgreen', 'darkgrey', 'darkkhaki', 'darkmagenta',
  'darkolivegreen', 'darkorange', 'darkorchid', 'darkred', 'darksalmon', 'darkseagreen',
  'darkslateblue', 'darkslategray', 'darkslategrey', 'darkturquoise', 'darkviolet', 'deeppink',
  'deepskyblue', 'dimgray', 'dimgrey', 'dodgerblue', 'firebrick', 'floralwhite', 'forestgreen',
  'fuchsia', 'gainsboro', 'ghostwhite', 'gold', 'goldenrod', 'gray', 'green', 'greenyellow',
  'grey', 'honeydew', 'hotpink', 'indianred', 'indigo', 'ivory', 'khaki', 'lavender',
  'lavenderblush', 'lawngreen', 'lemonchiffon', 'lightblue', 'lightcoral', 'lightcyan',
  'lightgoldenrodyellow', 'lightgray', 'lightgreen', 'lightgrey', 'lightpink', 'lightsalmon',
  'lightseagreen', 'lightskyblue', 'lightslategray', 'lightslategrey', 'lightsteelblue',
  'lightyellow', 'lime', 'limegreen', 'linen', 'magenta', 'maroon', 'mediumaquamarine',
  'mediumblue', 'mediumorchid', 'mediumpurple', 'mediumseagreen', 'mediumslateblue',
  'mediumspringgreen', 'mediumturquoise', 'mediumvioletred', 'midnightblue', 'mintcream',
  'mistyrose', 'moccasin', 'navajowhite', 'navy', 'oldlace', 'olive', 'olivedrab', 'orange',
  'orangered', 'orchid', 'palegoldenrod', 'palegreen', 'paleturquoise', 'palevioletred',
  'papayawhip', 'peachpuff', 'peru', 'pink', 'plum', 'powderblue', 'purple', 'rebeccapurple',
  'red', 'rosybrown', 'royalblue', 'saddlebrown', 'salmon', 'sandybrown', 'seagreen', 'seashell',
  'sienna', 'silver', 'skyblue', 'slateblue', 'slategray', 'slategrey', 'snow', 'springgreen',
  'steelblue', 'tan', 'teal', 'thistle', 'tomato', 'turquoise', 'violet', 'wheat', 'white',
  'whitesmoke', 'yellow', 'yellowgreen', 'transparent', 'currentcolor',
];

const css = readFileSync(resolve(__dirname, 'PlanView.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every `property: value` declaration, with its value. */
function declarations(): Array<{ prop: string; value: string }> {
  const out: Array<{ prop: string; value: string }> = [];
  const re = /([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    out.push({ prop: m[1], value: m[2].trim() });
  }
  return out;
}

/** Colour literals left in a value once `var(...)` references are removed. */
function literalColours(value: string): string[] {
  const rest = value.replace(/var\(\s*--[\w-]+\s*(?:,[^)]*)?\)/g, ' ');
  const found: string[] = [];
  found.push(...(rest.match(/#[0-9a-f]{3,8}\b/gi) ?? []));
  found.push(...(rest.match(/\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(/gi) ?? []));
  for (const word of rest.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (NAMED_COLOURS.includes(word)) found.push(word);
  }
  return found;
}

describe('PlanView.css colours', () => {
  it('has declarations to check', () => {
    expect(declarations().length).toBeGreaterThan(20);
  });

  it('uses var(--name) for every colour value', () => {
    const offenders = declarations()
      .map((d) => ({ ...d, colours: literalColours(d.value) }))
      .filter((d) => d.colours.length > 0)
      .map((d) => `${d.prop}: ${d.value}`);
    expect(offenders).toEqual([]);
  });

  it('detects literal colours (sanity check of the detector)', () => {
    expect(literalColours('#fff')).not.toEqual([]);
    expect(literalColours('rgba(0, 0, 0, 0.5)')).not.toEqual([]);
    expect(literalColours('hsl(10 20% 30%)')).not.toEqual([]);
    expect(literalColours('1px solid red')).toEqual(['red']);
    expect(literalColours('var(--color-panel)')).toEqual([]);
  });

  it('references colour properties through variables', () => {
    const colourProps = ['fill', 'stroke', 'color', 'background', 'border-color'];
    const uses = declarations().filter((d) => colourProps.includes(d.prop) && d.value !== 'none');
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u.value).toMatch(/var\(--[\w-]+\)/);
  });
});
