/** An audit-log event of the kind TDP's activity log previews. All identifiers are made up. */
export const activityLogEvent = {
  category: "event",
  tags: {},
  source: {
    id: "tdp",
    type: "platform",
    tracking: {
      ipaddress: "203.0.113.24",
      useragent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      token: "ybiWYKg",
      other: null,
    },
  },
  id: "a8af58ce-255f-4ceb-a143-931cc9661446",
  type: "user.login.v1",
  created_at: "2026-12-02T21:10:27.126Z",
  tenant_id: "0ad4a232-f5fd-4de6-a38d-27d44c806eac",
  org_slug: "access-groups-demo",
  actor: {
    id: "d16b2580-a0b1-7053-22db-425d70e539c2",
    type: "user",
    name: "Ada Example",
    email: "ada@example.com",
  },
  action: "login",
  target: {
    id: "d16b2580-a0b1-7053-22db-425d70e539c2",
    type: "user",
    roles: ["org-admin", "data-reader"],
  },
  before: {},
  after: {
    session: { mfa: true, attempts: 1, ttl_seconds: 43_200 },
  },
};

const MIN_SIZE_BYTES = 1024;
const SIZE_SPREAD_BYTES = 500_000;
/** Primes, so the generated sizes and checksums look scattered rather than sequential. */
const SIZE_STEP = 7919;
const CHECKSUM_STEP = 2_654_435_761;

/**
 * A document large enough to need care: 1,500 file records, about 20,000 nodes
 * and 21,000 lines of pretty-printed source.
 */
export function buildLargeDocument(count = 1500) {
  const instruments = ["plate-reader", "hplc", "qpcr", "mass-spec"];
  return {
    total: count,
    files: Array.from({ length: count }, (_, index) => ({
      id: `file-${String(index).padStart(5, "0")}`,
      path: `/raw/${instruments[index % instruments.length]}/run-${index}.json`,
      size_bytes: MIN_SIZE_BYTES + ((index * SIZE_STEP) % SIZE_SPREAD_BYTES),
      instrument: instruments[index % instruments.length],
      labels: { project: `proj-${index % 12}`, validated: index % 3 === 0 },
      checksums: [`sha256:${(index * CHECKSUM_STEP).toString(16)}`],
    })),
  };
}
