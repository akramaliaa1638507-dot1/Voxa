import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface MedicationItem {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructionsEn: string;
  instructionsUr: string;
}

export interface PatientVitals {
  bp?: string;
  temp?: string;
  pulse?: string;
  weight?: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default('').notNull(),
  photoUrl: text('photo_url').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  defaultLanguage: text('default_language').default('auto').notNull(),
  preferredVoice: text('preferred_voice').default('Kore').notNull(),
  clinicName: text('clinic_name').default('Al-Shifa Medical Clinic').notNull(),
  doctorName: text('doctor_name').default('Dr. ').notNull(),
  doctorCredentials: text('doctor_credentials').default('MBBS, FCPS').notNull(),
  licenseNumber: text('license_number').default('').notNull(),
  clinicPhone: text('clinic_phone').default('').notNull(),
  clinicAddress: text('clinic_address').default('').notNull(),
  officeSignature: text('office_signature').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const voiceCommands = pgTable('voice_commands', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  transcript: text('transcript').notNull(),
  detectedLanguage: text('detected_language').default('en').notNull(),
  mode: text('mode').default('general').notNull(),
  intent: text('intent').default('').notNull(),
  assistantReply: text('assistant_reply').notNull(),
  linkedEntityType: text('linked_entity_type'),
  linkedEntityId: integer('linked_entity_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const prescriptions = pgTable('prescriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  rxNumber: text('rx_number').notNull().unique(),
  patientName: text('patient_name').notNull(),
  patientAge: text('patient_age').default('').notNull(),
  patientGender: text('patient_gender').default('Male').notNull(),
  vitals: jsonb('vitals').$type<PatientVitals>().default({}).notNull(),
  complaint: text('complaint').default('').notNull(),
  diagnosis: text('diagnosis').default('').notNull(),
  medications: jsonb('medications').$type<MedicationItem[]>().default([]).notNull(),
  adviceEn: text('advice_en').default('').notNull(),
  adviceUr: text('advice_ur').default('').notNull(),
  followUpDate: text('follow_up_date').default('').notNull(),
  rawDictation: text('raw_dictation').default('').notNull(),
  status: text('status').default('issued').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const emailDrafts = pgTable('email_drafts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  toAddress: text('to_address').default('').notNull(),
  ccAddress: text('cc_address').default('').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  tone: text('tone').default('formal').notNull(),
  language: text('language').default('en').notNull(),
  status: text('status').default('draft').notNull(),
  rawDictation: text('raw_dictation').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  priority: text('priority').default('medium').notNull(),
  status: text('status').default('todo').notNull(),
  dueDate: text('due_date').default('').notNull(),
  category: text('category').default('office').notNull(),
  language: text('language').default('en').notNull(),
  sourceCommandId: integer('source_command_id').references(() => voiceCommands.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.userId],
  }),
  voiceCommands: many(voiceCommands),
  prescriptions: many(prescriptions),
  emailDrafts: many(emailDrafts),
  tasks: many(tasks),
}));
