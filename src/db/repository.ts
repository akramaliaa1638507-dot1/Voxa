import { and, count, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  emailDrafts,
  prescriptions,
  tasks,
  userSettings,
  users,
  voiceCommands,
  type MedicationItem,
  type PatientVitals,
} from './schema.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = '',
  photoUrl = '',
) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, displayName, photoUrl })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          photoUrl,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function getOrCreateSettings(userId: number, fallbackDoctorName = '') {
  try {
    const existing = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    if (existing[0]) {
      return existing[0];
    }

    const inserted = await db
      .insert(userSettings)
      .values({
        userId,
        doctorName: fallbackDoctorName ? `Dr. ${fallbackDoctorName.replace(/^Dr\.?\s*/i, '')}` : 'Dr. ',
      })
      .onConflictDoNothing()
      .returning();

    if (inserted[0]) {
      return inserted[0];
    }

    const reloaded = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return reloaded[0];
  } catch (error) {
    wrapDbError('getOrCreateSettings', error);
  }
}

export async function updateSettings(
  userId: number,
  patch: Partial<{
    defaultLanguage: string;
    preferredVoice: string;
    clinicName: string;
    doctorName: string;
    doctorCredentials: string;
    licenseNumber: string;
    clinicPhone: string;
    clinicAddress: string;
    officeSignature: string;
  }>,
) {
  try {
    await getOrCreateSettings(userId);
    const updated = await db
      .update(userSettings)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(userSettings.userId, userId))
      .returning();
    return updated[0];
  } catch (error) {
    wrapDbError('updateSettings', error);
  }
}

export async function getDashboardSummary(userId: number) {
  try {
    const [cmdCount, rxCount, emailCount, openTaskCount, recentCommands, recentRx, recentEmails, recentTasks] =
      await Promise.all([
        db.select({ value: count() }).from(voiceCommands).where(eq(voiceCommands.userId, userId)),
        db.select({ value: count() }).from(prescriptions).where(eq(prescriptions.userId, userId)),
        db.select({ value: count() }).from(emailDrafts).where(eq(emailDrafts.userId, userId)),
        db
          .select({ value: count() })
          .from(tasks)
          .where(and(eq(tasks.userId, userId), eq(tasks.status, 'todo'))),
        db
          .select()
          .from(voiceCommands)
          .where(eq(voiceCommands.userId, userId))
          .orderBy(desc(voiceCommands.createdAt))
          .limit(20),
        db
          .select()
          .from(prescriptions)
          .where(eq(prescriptions.userId, userId))
          .orderBy(desc(prescriptions.createdAt))
          .limit(5),
        db
          .select()
          .from(emailDrafts)
          .where(eq(emailDrafts.userId, userId))
          .orderBy(desc(emailDrafts.createdAt))
          .limit(5),
        db
          .select()
          .from(tasks)
          .where(eq(tasks.userId, userId))
          .orderBy(desc(tasks.createdAt))
          .limit(6),
      ]);

    return {
      stats: {
        voiceCommands: Number(cmdCount[0]?.value ?? 0),
        prescriptions: Number(rxCount[0]?.value ?? 0),
        emailDrafts: Number(emailCount[0]?.value ?? 0),
        openTasks: Number(openTaskCount[0]?.value ?? 0),
      },
      recentCommands,
      recentPrescriptions: recentRx,
      recentEmails,
      recentTasks,
    };
  } catch (error) {
    wrapDbError('getDashboardSummary', error);
  }
}

export async function listVoiceCommands(userId: number) {
  try {
    return await db
      .select()
      .from(voiceCommands)
      .where(eq(voiceCommands.userId, userId))
      .orderBy(desc(voiceCommands.createdAt))
      .limit(100);
  } catch (error) {
    wrapDbError('listVoiceCommands', error);
  }
}

export async function createVoiceCommand(data: {
  userId: number;
  transcript: string;
  detectedLanguage: string;
  mode: string;
  intent: string;
  assistantReply: string;
  linkedEntityType?: string | null;
  linkedEntityId?: number | null;
}) {
  try {
    const inserted = await db
      .insert(voiceCommands)
      .values({
        userId: data.userId,
        transcript: data.transcript,
        detectedLanguage: data.detectedLanguage,
        mode: data.mode,
        intent: data.intent,
        assistantReply: data.assistantReply,
        linkedEntityType: data.linkedEntityType ?? null,
        linkedEntityId: data.linkedEntityId ?? null,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    wrapDbError('createVoiceCommand', error);
  }
}

export async function linkVoiceCommand(
  userId: number,
  commandId: number,
  entityType: string,
  entityId: number,
) {
  try {
    await db
      .update(voiceCommands)
      .set({ linkedEntityType: entityType, linkedEntityId: entityId })
      .where(and(eq(voiceCommands.id, commandId), eq(voiceCommands.userId, userId)));
  } catch (error) {
    wrapDbError('linkVoiceCommand', error);
  }
}

export async function deleteVoiceCommand(userId: number, id: number) {
  try {
    const deleted = await db
      .delete(voiceCommands)
      .where(and(eq(voiceCommands.id, id), eq(voiceCommands.userId, userId)))
      .returning({ id: voiceCommands.id });
    return deleted[0] ?? null;
  } catch (error) {
    wrapDbError('deleteVoiceCommand', error);
  }
}

function generateRxNumber(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RX-${y}${m}${d}-${rand}`;
}

export async function listPrescriptions(userId: number) {
  try {
    return await db
      .select()
      .from(prescriptions)
      .where(eq(prescriptions.userId, userId))
      .orderBy(desc(prescriptions.createdAt));
  } catch (error) {
    wrapDbError('listPrescriptions', error);
  }
}

export async function createPrescription(
  userId: number,
  input: {
    rxNumber?: string;
    patientName: string;
    patientAge: string;
    patientGender: string;
    vitals: PatientVitals;
    complaint: string;
    diagnosis: string;
    medications: MedicationItem[];
    adviceEn: string;
    adviceUr: string;
    followUpDate: string;
    rawDictation?: string;
    status?: string;
  },
) {
  try {
    const inserted = await db
      .insert(prescriptions)
      .values({
        userId,
        rxNumber: input.rxNumber?.trim() || generateRxNumber(),
        patientName: input.patientName,
        patientAge: input.patientAge,
        patientGender: input.patientGender,
        vitals: input.vitals ?? {},
        complaint: input.complaint,
        diagnosis: input.diagnosis,
        medications: input.medications ?? [],
        adviceEn: input.adviceEn,
        adviceUr: input.adviceUr,
        followUpDate: input.followUpDate,
        rawDictation: input.rawDictation ?? '',
        status: input.status ?? 'issued',
      })
      .returning();
    return inserted[0];
  } catch (error) {
    wrapDbError('createPrescription', error);
  }
}

export async function updatePrescription(
  userId: number,
  id: number,
  patch: Partial<{
    patientName: string;
    patientAge: string;
    patientGender: string;
    vitals: PatientVitals;
    complaint: string;
    diagnosis: string;
    medications: MedicationItem[];
    adviceEn: string;
    adviceUr: string;
    followUpDate: string;
    status: string;
  }>,
) {
  try {
    const updated = await db
      .update(prescriptions)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(prescriptions.id, id), eq(prescriptions.userId, userId)))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    wrapDbError('updatePrescription', error);
  }
}

export async function deletePrescription(userId: number, id: number) {
  try {
    const deleted = await db
      .delete(prescriptions)
      .where(and(eq(prescriptions.id, id), eq(prescriptions.userId, userId)))
      .returning({ id: prescriptions.id });
    return deleted[0] ?? null;
  } catch (error) {
    wrapDbError('deletePrescription', error);
  }
}

export async function listEmailDrafts(userId: number) {
  try {
    return await db
      .select()
      .from(emailDrafts)
      .where(eq(emailDrafts.userId, userId))
      .orderBy(desc(emailDrafts.updatedAt));
  } catch (error) {
    wrapDbError('listEmailDrafts', error);
  }
}

export async function createEmailDraft(
  userId: number,
  input: {
    toAddress?: string;
    ccAddress?: string;
    subject: string;
    body: string;
    tone?: string;
    language?: string;
    status?: string;
    rawDictation?: string;
  },
) {
  try {
    const inserted = await db
      .insert(emailDrafts)
      .values({
        userId,
        toAddress: input.toAddress ?? '',
        ccAddress: input.ccAddress ?? '',
        subject: input.subject,
        body: input.body,
        tone: input.tone ?? 'formal',
        language: input.language ?? 'en',
        status: input.status ?? 'draft',
        rawDictation: input.rawDictation ?? '',
      })
      .returning();
    return inserted[0];
  } catch (error) {
    wrapDbError('createEmailDraft', error);
  }
}

export async function updateEmailDraft(
  userId: number,
  id: number,
  patch: Partial<{
    toAddress: string;
    ccAddress: string;
    subject: string;
    body: string;
    tone: string;
    language: string;
    status: string;
  }>,
) {
  try {
    const updated = await db
      .update(emailDrafts)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(emailDrafts.id, id), eq(emailDrafts.userId, userId)))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    wrapDbError('updateEmailDraft', error);
  }
}

export async function deleteEmailDraft(userId: number, id: number) {
  try {
    const deleted = await db
      .delete(emailDrafts)
      .where(and(eq(emailDrafts.id, id), eq(emailDrafts.userId, userId)))
      .returning({ id: emailDrafts.id });
    return deleted[0] ?? null;
  } catch (error) {
    wrapDbError('deleteEmailDraft', error);
  }
}

export async function listTasks(userId: number) {
  try {
    return await db
      .select()
      .from(tasks)
      .where(eq(tasks.userId, userId))
      .orderBy(desc(tasks.createdAt));
  } catch (error) {
    wrapDbError('listTasks', error);
  }
}

export async function createTask(
  userId: number,
  input: {
    title: string;
    description?: string;
    priority?: string;
    status?: string;
    dueDate?: string;
    category?: string;
    language?: string;
    sourceCommandId?: number | null;
  },
) {
  try {
    const inserted = await db
      .insert(tasks)
      .values({
        userId,
        title: input.title,
        description: input.description ?? '',
        priority: input.priority ?? 'medium',
        status: input.status ?? 'todo',
        dueDate: input.dueDate ?? '',
        category: input.category ?? 'office',
        language: input.language ?? 'en',
        sourceCommandId: input.sourceCommandId ?? null,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    wrapDbError('createTask', error);
  }
}

export async function updateTask(
  userId: number,
  id: number,
  patch: Partial<{
    title: string;
    description: string;
    priority: string;
    status: string;
    dueDate: string;
    category: string;
    language: string;
  }>,
) {
  try {
    const updated = await db
      .update(tasks)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    wrapDbError('updateTask', error);
  }
}

export async function deleteTask(userId: number, id: number) {
  try {
    const deleted = await db
      .delete(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .returning({ id: tasks.id });
    return deleted[0] ?? null;
  } catch (error) {
    wrapDbError('deleteTask', error);
  }
}
