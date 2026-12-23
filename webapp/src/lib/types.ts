export const STATUSES = ["productie", "ontwikkeling", "uitgefaseerd"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  productie: "In productie",
  ontwikkeling: "In ontwikkeling",
  uitgefaseerd: "Uitgefaseerd",
};

export type Stack = { id: number; name: string; description: string };

export type App = {
  id: number;
  name: string;
  description: string;
  owner: string;
  status: Status;
  stackId: number;
};

/** Een rij uit de watchlist. stackId 0 = geen stack. */
export type Vendor = { id: number; vendor: string; products: string; stack: string; stackId: number };
