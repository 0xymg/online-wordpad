/*
 * The one-row toolbar's colour accents (features.compactToolbar): Mornin
 * Sheets' way of colouring a ribbon (apps/webmail/src/sections/sheets/
 * sheets-icons.tsx in Mornin) on this toolbar's own Phosphor glyphs, for
 * the commands Word colours. Two kinds:
 *   - marked: a line glyph's markers (bullets, numbers, the indent arrow)
 *     in the accent colour, the rest in the text colour;
 *   - filled: the glyph's duotone fill in the accent colour under its
 *     outline (Sheets' duoIcon).
 * Sheets' colours: blue #2F7BD8, amber #E9A400. The two-row toolbar does not
 * use this module's icons. Path data: the same Phosphor paths as icons.tsx.
 */
type Props = { size: number };

function marked(name: string, rest: string, marks: string, color: string) {
  const Icon = ({ size }: Props) => (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" data-accent-icon={name}>
      <path d={rest} />
      <path d={marks} fill={color} />
    </svg>
  );
  Icon.displayName = name;
  return Icon;
}

function filled(name: string, outline: string, fill: string, color: string, opacity: number) {
  const Icon = ({ size }: Props) => (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" data-accent-icon={name}>
      <path d={fill} fill={color} fillOpacity={opacity} />
      <path d={outline} />
    </svg>
  );
  Icon.displayName = name;
  return Icon;
}

export const AccentListBullets = /* @__PURE__ */ marked("ListBullets", "M80,64a8,8,0,0,1,8-8H216a8,8,0,0,1,0,16H88A8,8,0,0,1,80,64Zm136,56H88a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Zm0,64H88a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z", "M44,52A12,12,0,1,0,56,64,12,12,0,0,0,44,52Zm0,64a12,12,0,1,0,12,12A12,12,0,0,0,44,116Zm0,64a12,12,0,1,0,12,12A12,12,0,0,0,44,180Z", "#2F7BD8");
export const AccentListNumbers = /* @__PURE__ */ marked("ListNumbers", "M224,128a8,8,0,0,1-8,8H104a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM104,72H216a8,8,0,0,0,0-16H104a8,8,0,0,0,0,16ZM216,184H104a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z", "M43.58,55.16,48,52.94V104a8,8,0,0,0,16,0V40a8,8,0,0,0-11.58-7.16l-16,8a8,8,0,0,0,7.16,14.32ZM79.77,156.72a23.73,23.73,0,0,0-9.6-15.95,24.86,24.86,0,0,0-34.11,4.7,23.63,23.63,0,0,0-3.57,6.46,8,8,0,1,0,15,5.47,7.84,7.84,0,0,1,1.18-2.13,8.76,8.76,0,0,1,12-1.59A7.91,7.91,0,0,1,63.93,159a7.64,7.64,0,0,1-1.57,5.78,1,1,0,0,0-.08.11L33.59,203.21A8,8,0,0,0,40,216H72a8,8,0,0,0,0-16H56l19.08-25.53A23.47,23.47,0,0,0,79.77,156.72Z", "#2F7BD8");
export const AccentTextIndent = /* @__PURE__ */ marked("TextIndent", "M224,128a8,8,0,0,1-8,8H112a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM112,72H216a8,8,0,0,0,0-16H112a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z", "M34.34,141.66a8,8,0,0,0,11.32,0l40-40a8,8,0,0,0,0-11.32l-40-40A8,8,0,0,0,34.34,61.66L68.69,96,34.34,130.34A8,8,0,0,0,34.34,141.66Z", "#2F7BD8");
export const AccentTextOutdent = /* @__PURE__ */ marked("TextOutdent", "M224,128a8,8,0,0,1-8,8H112a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM112,72H216a8,8,0,0,0,0-16H112a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z", "M72,144a8,8,0,0,0,5.66-13.66L43.31,96,77.66,61.66A8,8,0,0,0,66.34,50.34l-40,40a8,8,0,0,0,0,11.32l40,40A8,8,0,0,0,72,144Z", "#2F7BD8");
export const AccentImageSquare = /* @__PURE__ */ filled("ImageSquare", "M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM48,48H208v77.38l-24.69-24.7a16,16,0,0,0-22.62,0L53.37,208H48ZM208,208H76l96-96,36,36v60ZM96,120A24,24,0,1,0,72,96,24,24,0,0,0,96,120Zm0-32a8,8,0,1,1-8,8A8,8,0,0,1,96,88Z", "M208,40H48a8,8,0,0,0-8,8V208a8,8,0,0,0,8,8h8.69L166.34,106.34a8,8,0,0,1,11.32,0L216,144.69V48A8,8,0,0,0,208,40ZM96,112a16,16,0,1,1,16-16A16,16,0,0,1,96,112Z", "#2F7BD8", 0.55);
export const AccentSmiley = /* @__PURE__ */ filled("Smiley", "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216ZM80,108a12,12,0,1,1,12,12A12,12,0,0,1,80,108Zm96,0a12,12,0,1,1-12-12A12,12,0,0,1,176,108Zm-1.07,48c-10.29,17.79-27.4,28-46.93,28s-36.63-10.2-46.92-28a8,8,0,1,1,13.84-8c7.47,12.91,19.21,20,33.08,20s25.61-7.1,33.07-20a8,8,0,0,1,13.86,8Z", "M224,128a96,96,0,1,1-96-96A96,96,0,0,1,224,128Z", "#E9A400", 0.85);
