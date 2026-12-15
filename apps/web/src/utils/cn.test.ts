import { describe, it, expect } from 'vitest';
import { formatFCFA, formatNumber, formatDateFR, formatDateTimeFR, formatTimeFR, generateClientUuid, getInitials, truncate, debounce } from './cn.js';

// Helper for non-breaking space
const NBSP = ' ';

describe('utils/cn', () => {
  describe('formatFCFA', () => {
    it('formats 0 as "0 F CFA"', () => {
      expect(formatFCFA(0)).toBe(`0${NBSP}F${NBSP}CFA`);
    });

    it('formats positive numbers with non-breaking spaces', () => {
      expect(formatFCFA(1000)).toBe(`1${NBSP}000${NBSP}F${NBSP}CFA`);
      expect(formatFCFA(1000000)).toBe(`1${NBSP}000${NBSP}000${NBSP}F${NBSP}CFA`);
    });

    it('formats negative numbers', () => {
      expect(formatFCFA(-500)).toBe(`-500${NBSP}F${NBSP}CFA`);
    });

    it('handles bigint', () => {
      expect(formatFCFA(BigInt(1500))).toBe(`1${NBSP}500${NBSP}F${NBSP}CFA`);
    });
  });

  describe('formatNumber', () => {
    it('formats numbers with French locale and non-breaking spaces', () => {
      expect(formatNumber(1000)).toBe(`1${NBSP}000`);
      expect(formatNumber(1.5)).toBe('1,5');
    });
  });

  describe('formatDateFR', () => {
    it('formats date in French format', () => {
      const date = new Date('2024-01-15');
      expect(formatDateFR(date)).toBe('15/01/2024');
    });
  });

  describe('formatDateTimeFR', () => {
    it('formats datetime in French format', () => {
      const date = new Date('2024-01-15T14:30:00');
      expect(formatDateTimeFR(date)).toContain('15/01/2024');
      expect(formatDateTimeFR(date)).toContain('14:30');
    });
  });

  describe('formatTimeFR', () => {
    it('formats time in French format', () => {
      const date = new Date('2024-01-15T14:30:00');
      expect(formatTimeFR(date)).toBe('14:30');
    });
  });

  describe('generateClientUuid', () => {
    it('generates a UUID string', () => {
      const uuid = generateClientUuid();
      expect(typeof uuid).toBe('string');
      expect(uuid.length).toBeGreaterThan(0);
    });

    it('generates unique UUIDs', () => {
      const uuid1 = generateClientUuid();
      const uuid2 = generateClientUuid();
      expect(uuid1).not.toBe(uuid2);
    });
  });

  describe('getInitials', () => {
    it('extracts initials from name', () => {
      expect(getInitials('Jean Dupont')).toBe('JD');
      expect(getInitials('Marie Antoinette')).toBe('MA');
      expect(getInitials('X')).toBe('X');
    });
  });

  describe('truncate', () => {
    it('truncates long strings with ellipsis', () => {
      // truncate truncates at character count and adds U+2026 (horizontal ellipsis)
      expect(truncate('Hello World', 8)).toBe('Hello W…');
      expect(truncate('Hi', 10)).toBe('Hi');
    });
  });

  describe('debounce', () => {
    it('delays function execution', async () => {
      let count = 0;
      const fn = debounce(() => { count++; }, 50);
      fn();
      fn();
      fn();
      expect(count).toBe(0);
      await new Promise(r => setTimeout(r, 100));
      expect(count).toBe(1);
    });
  });
});