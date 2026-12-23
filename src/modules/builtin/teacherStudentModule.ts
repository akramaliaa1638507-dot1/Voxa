import type { VoxaModule } from '../types.ts';

export const teacherStudentModule: VoxaModule = {
  id: 'student',
  name: 'Teacher & Student',
  description:
    'Voice-generated lesson plans, exam/quiz papers, homework notes, instant topic explanations, and study summaries in any language.',
  iconKey: 'graduation',
  category: 'education',
  builtIn: true,
  supportsPdfExport: true,
  systemPromptTemplate:
    'Act as a clear multilingual teacher & academic study assistant. Convert the spoken request into a structured document matching its type (Lesson Plan, Exam / Quiz Paper, Homework Notes, Topic Explanation, or Study Summary). Write subject/grade, crisp summary/objectives, core concepts/explanation, numbered quiz/exam questions with answer key, and review date in the EXACT language spoken by the user.',
  routingKeywords: [
    'study',
    'lecture',
    'notes',
    'exam',
    'quiz',
    'lesson',
    'teacher',
    'student',
    'homework',
    'explain',
    'summary',
    'syllabus',
    'سبق',
    'امتحان',
    'سوالات',
    'نوٹس',
    'ہوم ورک',
    'تشریح',
    'دراسة',
    'درس',
    'اختبار',
    'examen',
    'étudier',
  ],
  fields: [
    { key: 'subject', label: 'Subject / Course', type: 'text', required: true },
    {
      key: 'docType',
      label: 'Material Type',
      type: 'select',
      options: ['Lesson Plan', 'Exam / Quiz Paper', 'Homework Notes', 'Topic Explanation', 'Study Summary'],
    },
    { key: 'summary', label: 'Overview / Objectives', type: 'textarea' },
    { key: 'keyConcepts', label: 'Explanation / Lesson Outline', type: 'textarea' },
    { key: 'practiceQuestions', label: 'Quiz / Exam Questions & Answers', type: 'textarea' },
    { key: 'reviewDate', label: 'Class / Exam Date', type: 'date' },
  ],
  examplePrompts: [
    {
      label: 'Quiz Paper (EN)',
      lang: 'en',
      text: 'Create a Grade 8 Science quiz on photosynthesis with 5 MCQs, 2 short questions, and an answer key.',
    },
    {
      label: 'Lesson Plan (EN)',
      lang: 'en',
      text: 'Prepare a 40-minute lesson plan introducing fractions to Grade 4 students with warm-up, examples, and homework.',
    },
    {
      label: 'امتحانی نوٹس (اردو)',
      lang: 'ur',
      text: 'مغلیہ سلطنت کے انتظامی نظام پر مختصر امتحانی نوٹس اور تین اہم سوالات مع جواب بنائیں۔',
    },
  ],
};
