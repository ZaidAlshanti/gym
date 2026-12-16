import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["ADMIN", "TRAINER", "MEMBER"]);

export const membershipStatusEnum = pgEnum("membership_status", [
  "ACTIVE",
  "EXPIRED",
  "CANCELLED",
  "PAUSED",
]);

export const bookingStatusEnum = pgEnum("booking_status", [
  "CONFIRMED",
  "CANCELLED",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    role: userRoleEnum("role").notNull().default("MEMBER"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("users_email_unique_idx").on(sql`lower(${table.email})`),
    index("users_role_idx").on(table.role),
    index("users_is_active_idx").on(table.isActive),
    index("users_role_is_active_idx").on(table.role, table.isActive),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planName: varchar("plan_name", { length: 120 }).notNull(),
    status: membershipStatusEnum("status").notNull().default("ACTIVE"),
    startDate: timestamp("start_date", { withTimezone: true }).notNull(),
    endDate: timestamp("end_date", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("memberships_user_id_idx").on(table.userId),
    index("memberships_status_end_date_idx").on(table.status, table.endDate),
    index("memberships_user_status_end_idx").on(
      table.userId,
      table.status,
      table.endDate,
    ),
    check(
      "memberships_valid_date_range",
      sql`${table.endDate} > ${table.startDate}`,
    ),
  ],
);

export const gymClasses = pgTable(
  "gym_classes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    capacity: integer("capacity").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("gym_classes_trainer_id_idx").on(table.trainerId),
    index("gym_classes_starts_at_idx").on(table.startsAt),
    index("gym_classes_schedule_range_idx").on(table.startsAt, table.endsAt),
    check("gym_classes_positive_capacity", sql`${table.capacity} > 0`),
    check(
      "gym_classes_valid_time_range",
      sql`${table.endsAt} > ${table.startsAt}`,
    ),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => gymClasses.id, { onDelete: "cascade" }),
    status: bookingStatusEnum("status").notNull().default("CONFIRMED"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("bookings_member_class_unique_idx").on(
      table.memberId,
      table.classId,
    ),
    index("bookings_member_id_idx").on(table.memberId),
    index("bookings_class_id_idx").on(table.classId),
    index("bookings_member_status_idx").on(table.memberId, table.status),
    index("bookings_class_status_idx").on(table.classId, table.status),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(memberships),
  taughtClasses: many(gymClasses),
  bookings: many(bookings),
}));

export const membershipsRelations = relations(memberships, ({ one }) => ({
  user: one(users, {
    fields: [memberships.userId],
    references: [users.id],
  }),
}));

export const gymClassesRelations = relations(gymClasses, ({ one, many }) => ({
  trainer: one(users, {
    fields: [gymClasses.trainerId],
    references: [users.id],
  }),
  bookings: many(bookings),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  member: one(users, {
    fields: [bookings.memberId],
    references: [users.id],
  }),
  gymClass: one(gymClasses, {
    fields: [bookings.classId],
    references: [gymClasses.id],
  }),
}));

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type MembershipStatus = (typeof membershipStatusEnum.enumValues)[number];
export type BookingStatus = (typeof bookingStatusEnum.enumValues)[number];

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type PublicUser = Omit<User, "passwordHash">;

export type Membership = typeof memberships.$inferSelect;
export type NewMembership = typeof memberships.$inferInsert;

export type GymClass = typeof gymClasses.$inferSelect;
export type NewGymClass = typeof gymClasses.$inferInsert;

export type Booking = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;
