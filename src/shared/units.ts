export const measurementUnits = ["unit", "liter", "pound", "kilogram"] as const;
export type MeasurementUnit = (typeof measurementUnits)[number];

export const unitLabels: Record<MeasurementUnit, string> = {
  unit: "Unidad",
  liter: "Litro",
  pound: "Libra",
  kilogram: "Kilogramo",
};
export const unitSymbols: Record<MeasurementUnit, string> = {
  unit: "uds.",
  liter: "L",
  pound: "lb",
  kilogram: "kg",
};

const amount = new Intl.NumberFormat("es-NI", { maximumFractionDigits: 3 });

export function stockLabel(stock: number, unit: MeasurementUnit) {
  return `${amount.format(stock)} ${unitSymbols[unit]}`;
}
