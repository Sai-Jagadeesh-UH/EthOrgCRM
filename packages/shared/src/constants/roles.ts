import { z } from 'zod'

export const ROLE = {
  CLIENT: 'client',
  ADMIN: 'admin',
} as const

export const RoleSchema = z.enum([ROLE.CLIENT, ROLE.ADMIN])
export type Role = z.infer<typeof RoleSchema>

export const USER_STATUS = {
  INVITED: 'invited',
  ACTIVE: 'active',
  SUSPENDED: 'suspended',
} as const

export const UserStatusSchema = z.enum([
  USER_STATUS.INVITED,
  USER_STATUS.ACTIVE,
  USER_STATUS.SUSPENDED,
])
export type UserStatus = z.infer<typeof UserStatusSchema>
