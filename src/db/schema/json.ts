import { customType } from "drizzle-orm/pg-core";

/**
 * jsonb that round-trips every JSON value unchanged. drizzle's built-in `jsonb` runs JSON.parse on
 * string values it reads back, which turns the stored string "15000.00" into the number 15000.
 * pg already parses jsonb on read, so reading is the identity; writing sends JSON text.
 */
export const json = customType<{ data: unknown; driverData: unknown }>({
  dataType: () => "jsonb",
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => value,
});
