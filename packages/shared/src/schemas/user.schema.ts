import { z } from 'zod'
import { RoleSchema, UserStatusSchema } from '../constants/roles'

export const UserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  username: z.string().nullable(),
  phone: z.string().nullable(),
  role: RoleSchema,
  status: UserStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type User = z.infer<typeof UserSchema>

export const SessionSchema = z.object({
  user: UserSchema,
})
export type Session = z.infer<typeof SessionSchema>

/** Admin pre-registers a client (or another admin). */
export const CreateUserSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  role: RoleSchema,
})
export type CreateUserInput = z.infer<typeof CreateUserSchema>

export const UpdateUserStatusSchema = z.object({
  status: UserStatusSchema,
})
export type UpdateUserStatusInput = z.infer<typeof UpdateUserStatusSchema>
