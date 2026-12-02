/**
 * @file Item Bank Shape & Taxonomy Integrity Guardrail Tests
 * Fails if:
 *  - any question references an unknown/missing skillSlug
 *  - any taxonomy skill has fewer than 2 linked questions
 *  - non-production seeder fails to throw on an unknown skillSlug
 *  - any track has fewer than 80 active items
 *  - more than 40% of items in any track fall into one difficulty band
 *  - IRT discrimination a falls outside [0.8, 2.0] or difficulty b misses [-2.5, 2.5] coverage
 */

import { jest } from '@jest/globals';
import { comprehensiveSkills } from '../../seed/skillsData.js';
import { allQuestions } from '../../seed/questions/allQuestions.js';
import { mapQuestionsWithSkillIds } from '../../seed/index.js';

const TRACKS = ['frontend', 'backend', 'fullstack', 'devops', 'datascience'];
const DIFFICULTY_BANDS = ['easy', 'medium', 'hard', 'expert'];

describe('Question Bank Integrity & IRT Shape Constraints', () => {
  const validSlugs = new Set(comprehensiveSkills.map((s) => s.slug));

  test('100% of seeded questions map to a valid taxonomy skillSlug', () => {
    const missing = allQuestions
      .filter((q) => !q.skillSlug || !validSlugs.has(q.skillSlug))
      .map((q) => ({ title: q.title, skillSlug: q.skillSlug || '<missing>', track: q.track }));

    expect(missing).toEqual([]);
  });

  test('Every skill in comprehensiveSkills has at least 2 linked questions', () => {
    const counts = new Map();
    for (const skill of comprehensiveSkills) {
      counts.set(skill.slug, 0);
    }
    for (const q of allQuestions) {
      if (counts.has(q.skillSlug)) {
        counts.set(q.skillSlug, counts.get(q.skillSlug) + 1);
      }
    }

    const underCovered = Array.from(counts.entries())
      .filter(([, count]) => count < 2)
      .map(([slug, count]) => ({ slug, count }));

    expect(underCovered).toEqual([]);
  });

  test('Seeder mapper THROWS in non-production on unknown skillSlug', () => {
    const skillMap = new Map([['javascript-core', 'skill_obj_id_1']]);
    const badBatch = [
      { title: 'Valid Question', track: 'frontend', skillSlug: 'javascript-core' },
      { title: 'Broken Question', track: 'backend', skillSlug: 'nonexistent-slug' }
    ];

    expect(() =>
      mapQuestionsWithSkillIds(badBatch, skillMap, { strict: true })
    ).toThrow(/Unknown or missing skillSlug "nonexistent-slug"/);
  });

  test.each(TRACKS)(
    'Track "%s" has >= 80 active items and <= 40% in any single difficulty band',
    (track) => {
      const activeItems = allQuestions.filter(
        (q) => q.track === track && (!q.status || q.status === 'active')
      );

      expect(activeItems.length).toBeGreaterThanOrEqual(80);

      for (const band of DIFFICULTY_BANDS) {
        const bandCount = activeItems.filter((q) => q.difficultyLevel === band).length;
        const share = bandCount / activeItems.length;
        expect(share).toBeLessThanOrEqual(0.4);
      }
    }
  );

  test('IRT parameters span b across [-2.5, 2.5] with discrimination a in [0.8, 2.0]', () => {
    const bValues = [];
    const invalidA = [];

    for (const q of allQuestions) {
      const a = q.irtParams?.a;
      const b = q.irtParams?.b;
      expect(typeof b).toBe('number');
      expect(b).toBeGreaterThanOrEqual(-2.5);
      expect(b).toBeLessThanOrEqual(2.5);
      bValues.push(b);

      if (typeof a !== 'number' || a < 0.8 || a > 2.0) {
        invalidA.push({ title: q.title, a });
      }
    }

    expect(invalidA).toEqual([]);
    expect(Math.min(...bValues)).toBeLessThanOrEqual(-2.0);
    expect(Math.max(...bValues)).toBeGreaterThanOrEqual(2.0);
  });
});
