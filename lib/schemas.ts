import { z } from "zod";

export const contactSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Please enter a valid email address"),
  phone: z.string().optional(),
  subject: z.enum(["booking", "private", "gear", "general"], {
    required_error: "Please select a subject",
  }),
  message: z.string().min(20, "Message must be at least 20 characters"),
  newsletter: z.boolean().optional(),
});

export const privateTripSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters"),
    email: z.string().email("Please enter a valid email address"),
    phone: z.string().optional(),
    dateFrom: z.string().date("Please choose a start date"),
    dateTo: z.string().date("Please choose an end date"),
    groupSize: z
      .number({ invalid_type_error: "Please enter the number of people" })
      .int("Please enter a whole number")
      .min(2, "Private trips are for 2 to 12 people")
      .max(12, "Private trips are for 2 to 12 people"),
    message: z.string().optional(),
    newsletter: z.boolean().optional(),
  })
  .refine((d) => d.dateFrom >= new Date().toISOString().slice(0, 10), {
    message: "The start date can't be in the past",
    path: ["dateFrom"],
  })
  .refine((d) => d.dateTo >= d.dateFrom, {
    message: "The end date must be after the start date",
    path: ["dateTo"],
  });

export type PrivateTripFormData = z.infer<typeof privateTripSchema>;

export type ContactFormData = z.infer<typeof contactSchema>;
