/**
 * Permission tests — verify the 6-role × 17-permission matrix.
 */
import { describe, it, expect } from 'vitest'
import {
  hasPermission,
  normalizeRole,
  rolePermissions,
  requirePermission,
  ForbiddenError,
  ROLES,
  PERMISSIONS,
} from '@/lib/permissions'

describe('Permission System', () => {
  describe('normalizeRole', () => {
    it('maps legacy roles to new roles', () => {
      expect(normalizeRole('accountant')).toBe('finance_manager')
      expect(normalizeRole('reviewer')).toBe('operator')
      expect(normalizeRole('read_only')).toBe('viewer')
      expect(normalizeRole('readonly')).toBe('viewer')
    })

    it('passes through new roles unchanged', () => {
      ROLES.forEach(role => {
        expect(normalizeRole(role)).toBe(role)
      })
    })

    it('defaults unknown roles to viewer', () => {
      expect(normalizeRole('superadmin')).toBe('viewer')
      expect(normalizeRole(null)).toBe('viewer')
      expect(normalizeRole(undefined)).toBe('viewer')
      expect(normalizeRole('')).toBe('viewer')
    })
  })

  describe('Owner role', () => {
    it('has all 17 permissions', () => {
      const perms = rolePermissions('owner')
      expect(perms.length).toBe(PERMISSIONS.length)
      PERMISSIONS.forEach(p => {
        expect(perms).toContain(p)
      })
    })
  })

  describe('Viewer role', () => {
    it('cannot mutate anything', () => {
      const ctx = { role: 'viewer' }
      expect(hasPermission(ctx, 'payments.view')).toBe(true)
      expect(hasPermission(ctx, 'payments.import')).toBe(false)
      expect(hasPermission(ctx, 'payments.reconcile')).toBe(false)
      expect(hasPermission(ctx, 'allocations.confirm')).toBe(false)
      expect(hasPermission(ctx, 'students.manage')).toBe(false)
      expect(hasPermission(ctx, 'fees.manage')).toBe(false)
      expect(hasPermission(ctx, 'refunds.issue')).toBe(false)
      expect(hasPermission(ctx, 'messages.send')).toBe(false)
      expect(hasPermission(ctx, 'users.manage')).toBe(false)
    })
  })

  describe('Auditor role', () => {
    it('can view audit and generate receipts but cannot mutate', () => {
      const ctx = { role: 'auditor' }
      expect(hasPermission(ctx, 'audit.view')).toBe(true)
      expect(hasPermission(ctx, 'receipts.generate')).toBe(true)
      expect(hasPermission(ctx, 'payments.view')).toBe(true)
      // Cannot mutate
      expect(hasPermission(ctx, 'allocations.confirm')).toBe(false)
      expect(hasPermission(ctx, 'refunds.issue')).toBe(false)
      expect(hasPermission(ctx, 'students.manage')).toBe(false)
      expect(hasPermission(ctx, 'users.manage')).toBe(false)
    })
  })

  describe('Operator role', () => {
    it('can reconcile and allocate but cannot manage users or fees', () => {
      const ctx = { role: 'operator' }
      expect(hasPermission(ctx, 'payments.reconcile')).toBe(true)
      expect(hasPermission(ctx, 'allocations.confirm')).toBe(true)
      expect(hasPermission(ctx, 'receipts.generate')).toBe(true)
      expect(hasPermission(ctx, 'messages.send')).toBe(true)
      // Cannot manage
      expect(hasPermission(ctx, 'users.manage')).toBe(false)
      expect(hasPermission(ctx, 'fees.manage')).toBe(false)
      expect(hasPermission(ctx, 'refunds.issue')).toBe(false)
      expect(hasPermission(ctx, 'integrations.manage')).toBe(false)
    })
  })

  describe('Finance Manager role', () => {
    it('can perform approved financial operations', () => {
      const ctx = { role: 'finance_manager' }
      expect(hasPermission(ctx, 'payments.import')).toBe(true)
      expect(hasPermission(ctx, 'payments.reconcile')).toBe(true)
      expect(hasPermission(ctx, 'allocations.confirm')).toBe(true)
      expect(hasPermission(ctx, 'fees.manage')).toBe(true)
      expect(hasPermission(ctx, 'refunds.issue')).toBe(true)
      expect(hasPermission(ctx, 'students.manage')).toBe(true)
      // Cannot manage users
      expect(hasPermission(ctx, 'users.manage')).toBe(false)
      expect(hasPermission(ctx, 'integrations.manage')).toBe(false)
    })
  })

  describe('requirePermission', () => {
    it('throws ForbiddenError when permission is missing', () => {
      const ctx = { role: 'viewer' }
      expect(() => requirePermission(ctx, 'payments.import')).toThrow(ForbiddenError)
    })

    it('does not throw when permission is present', () => {
      const ctx = { role: 'finance_manager' }
      expect(() => requirePermission(ctx, 'payments.import')).not.toThrow()
    })
  })

  describe('17 permissions exist', () => {
    it('has exactly 17 permissions', () => {
      expect(PERMISSIONS.length).toBe(17)
    })
  })

  describe('6 roles exist', () => {
    it('has exactly 6 roles', () => {
      expect(ROLES.length).toBe(6)
      expect(ROLES).toContain('owner')
      expect(ROLES).toContain('admin')
      expect(ROLES).toContain('finance_manager')
      expect(ROLES).toContain('operator')
      expect(ROLES).toContain('viewer')
      expect(ROLES).toContain('auditor')
    })
  })
})
