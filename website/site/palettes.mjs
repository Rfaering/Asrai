// The first option has no overrides. The viewer supplies Asrai's own colors.
export const palettes = [
  { name: 'Default', swatch: { light: ['#ffffff', '#52695f'], dark: ['#20352e', '#dcfc75'] } },
  { name: 'Cobalt',
    light: ['#2550d8', '#1631a1', '#ffffff', '#2849bb'],
    dark: ['#294cc8', '#98bfff', '#ffffff', '#8eb8ff'] },
  { name: 'Apricot',
    light: ['#ffdaaf', '#9c451f', '#572409', '#b1481b'],
    dark: ['#ffcd98', '#ff995d', '#522007', '#ffab77'] },
  { name: 'Orchid',
    light: ['#f3e7ff', '#7a39a4', '#452262', '#84389b'],
    dark: ['#48275e', '#e3b1ff', '#ffedff', '#d2a0ff'] },
];

export function settings(palette, scheme) {
  const values = palette[scheme];
  if (!values) return '';
  const keys = ['primaryColor', 'primaryBorderColor', 'primaryTextColor', 'lineColor'];
  const colors = keys.map((key, i) => '    ' + key + ': "' + values[i] + '"');
  return ['---', 'config:', '  theme: base', '  themeVariables:', ...colors, '---', ''].join('\n');
}
