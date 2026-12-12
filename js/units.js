// Distance units for the leg table and total, the same choices as the watch's Units setting.
// The choice lasts only while the page is open.

export const UNITS = {
  km: { metres: 1000, short: "km", name: "kilometres" },
  nm: { metres: 1852, short: "NM", name: "nautical miles" },
  mi: { metres: 1609.344, short: "mi", name: "miles" },
};

export const DEFAULT_UNIT = "km";

const unitOf = (unit) => UNITS[unit] || UNITS[DEFAULT_UNIT];

// metres in the given unit ("km", "nm" or "mi"); an unknown unit is kilometres
export function toUnit(metres, unit) {
  return metres / unitOf(unit).metres;
}

// "1.23 km", "0.66 NM", "0.76 mi"
export function formatDistance(metres, unit, digits = 2) {
  return `${toUnit(metres, unit).toFixed(digits)} ${unitOf(unit).short}`;
}

export function unitLabel(unit) {
  return unitOf(unit).short;
}
