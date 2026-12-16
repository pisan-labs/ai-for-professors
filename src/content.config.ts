import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Folder "01-start-here" becomes the id "start-here".
const idFromFolder = ({ entry }: { entry: string }) =>
  entry.split('/')[0].replace(/^\d+-/, '');

const modules = defineCollection({
  loader: glob({ pattern: '*/index.mdx', base: './content/modules', generateId: idFromFolder }),
  schema: z.object({
    number: z.number().int().min(1).max(25),
    title: z.string(),
    description: z.string(),
    minutes: z.number().int(),
    version: z.string(),
    lastChecked: z.string(),
    objectives: z.array(z.string()).length(3),
    inYourCourse: z.string(),
    sources: z.array(z.object({ title: z.string(), url: z.string().url().optional(), note: z.string().optional() })).min(1),
  }),
});

const quizzes = defineCollection({
  loader: glob({ pattern: '*/quiz.yaml', base: './content/modules', generateId: idFromFolder }),
  schema: z.object({
    draw: z.number().int().default(5),
    pass: z.number().int().default(4),
    questions: z
      .array(
        z.object({
          id: z.string(),
          type: z.enum(['single', 'multiple']),
          prompt: z.string(),
          options: z.array(z.string()).min(2),
          answer: z.array(z.number().int()).min(1),
          explanation: z.string(),
          section: z.string().optional(),
        }),
      )
      .min(5),
  }),
});

// Small projects: folder "flashcards" becomes the id "flashcards".
const projects = defineCollection({
  loader: glob({ pattern: '*/index.mdx', base: './content/projects', generateId: ({ entry }) => entry.split('/')[0] }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    minutes: z.number().int(),
    order: z.number().int(),
    lastChecked: z.string(),
    youGet: z.string(),
    relatedModules: z.array(z.number().int()).default([]),
    sources: z.array(z.object({ title: z.string(), url: z.string().url().optional(), note: z.string().optional() })).min(1),
  }),
});

export const collections = { modules, quizzes, projects };
