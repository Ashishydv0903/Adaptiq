/**
 * @file Seed & Taxonomy Integrity Audit Script
 * Audits question-to-skillSlug mappings, skill coverage, per-track counts,
 * and IRT item bank difficulty / discrimination distributions.
 */

import { comprehensiveSkills } from '../server/src/seed/skillsData.js';
import { sampleResources } from '../server/src/seed/sampleResources.js';
import { allQuestions } from '../server/src/seed/questions/allQuestions.js';

export function runSeedAudit() {
  const skillBySlug = new Map();
  for (const skill of comprehensiveSkills) {
    skillBySlug.set(skill.slug, skill);
  }

  const skillQuestionCounts = new Map();
  for (const skill of comprehensiveSkills) {
    skillQuestionCounts.set(skill.slug, 0);
  }

  const missingSlugs = new Map(); // slug -> { count, tracks: Set, titles: [] }
  const questionsWithoutSlug = [];
  const trackCounts = new Map();
  const trackDifficultyCounts = new Map();
  const globalDifficultyCounts = { easy: 0, medium: 0, hard: 0, expert: 0 };
  const irtStats = {
    bValues: [],
    aValues: []
  };

  for (let i = 0; i < allQuestions.length; i++) {
    const q = allQuestions[i];
    const slug = q.skillSlug;
    const track = q.track || 'unknown';
    const diff = q.difficultyLevel || 'medium';

    trackCounts.set(track, (trackCounts.get(track) || 0) + 1);
    if (!trackDifficultyCounts.has(track)) {
      trackDifficultyCounts.set(track, { easy: 0, medium: 0, hard: 0, expert: 0 });
    }
    const td = trackDifficultyCounts.get(track);
    td[diff] = (td[diff] || 0) + 1;
    globalDifficultyCounts[diff] = (globalDifficultyCounts[diff] || 0) + 1;

    if (typeof q.irtParams?.b === 'number') irtStats.bValues.push(q.irtParams.b);
    if (typeof q.irtParams?.a === 'number') irtStats.aValues.push(q.irtParams.a);

    if (!slug) {
      questionsWithoutSlug.push({ index: i, title: q.title, track });
      continue;
    }

    if (skillBySlug.has(slug)) {
      skillQuestionCounts.set(slug, (skillQuestionCounts.get(slug) || 0) + 1);
    } else {
      if (!missingSlugs.has(slug)) {
        missingSlugs.set(slug, { slug, count: 0, tracks: new Set(), sampleTitles: [] });
      }
      const entry = missingSlugs.get(slug);
      entry.count += 1;
      entry.tracks.add(track);
      if (entry.sampleTitles.length < 2) entry.sampleTitles.push(q.title);
    }
  }

  const resourceMissingSlugs = new Map();
  for (const r of sampleResources) {
    if (!r.skillSlug || !skillBySlug.has(r.skillSlug)) {
      resourceMissingSlugs.set(r.skillSlug || '<missing>', (resourceMissingSlugs.get(r.skillSlug || '<missing>') || 0) + 1);
    }
  }

  const skillsWithZeroQuestions = [];
  const skillsUnderTwoQuestions = [];
  for (const skill of comprehensiveSkills) {
    const count = skillQuestionCounts.get(skill.slug) || 0;
    if (count === 0) skillsWithZeroQuestions.push(skill.slug);
    if (count < 2) skillsUnderTwoQuestions.push({ slug: skill.slug, count });
  }

  const linkedQuestions = allQuestions.length - questionsWithoutSlug.length - Array.from(missingSlugs.values()).reduce((s, e) => s + e.count, 0);
  const totalPrerequisiteEdges = comprehensiveSkills.reduce(
    (sum, s) => sum + (Array.isArray(s.prerequisites) ? s.prerequisites.length : 0),
    0
  );

  return {
    totalSkills: comprehensiveSkills.length,
    totalPrerequisiteEdges,
    totalQuestions: allQuestions.length,
    totalResources: sampleResources.length,
    linkedQuestions,
    questionsWithoutSlugCount: questionsWithoutSlug.length,
    unmatchedQuestionCount: Array.from(missingSlugs.values()).reduce((s, e) => s + e.count, 0),
    unmatchedSlugs: Array.from(missingSlugs.values()).map((e) => ({
      slug: e.slug,
      count: e.count,
      tracks: Array.from(e.tracks),
      sampleTitles: e.sampleTitles
    })),
    resourceMissingSlugs: Array.from(resourceMissingSlugs.entries()).map(([slug, count]) => ({ slug, count })),
    skillsWithZeroQuestions,
    skillsUnderTwoQuestions,
    trackCounts: Object.fromEntries(trackCounts),
    trackDifficultyCounts: Object.fromEntries(trackDifficultyCounts),
    globalDifficultyCounts,
    irtRange: {
      bMin: irtStats.bValues.length ? Math.min(...irtStats.bValues) : null,
      bMax: irtStats.bValues.length ? Math.max(...irtStats.bValues) : null,
      aMin: irtStats.aValues.length ? Math.min(...irtStats.aValues) : null,
      aMax: irtStats.aValues.length ? Math.max(...irtStats.aValues) : null
    }
  };
}

if (import.meta.url === `file://${process.argv[1]}` || (process.argv[1] && process.argv[1].endsWith('audit-seed.js'))) {
  const report = runSeedAudit();

  console.log('\n=== AdaptIQ Seed & Taxonomy Audit ===');
  console.log(`Total Skills in Taxonomy (skillsData.js): ${report.totalSkills}`);
  console.log(`Total Prerequisite Edges (DAG):           ${report.totalPrerequisiteEdges}`);
  console.log(`Total Questions (allQuestions.js):        ${report.totalQuestions}`);
  console.log(`Total Resources (sampleResources.js):     ${report.totalResources}`);
  console.log(`Questions Linked to Valid Skill:          ${report.linkedQuestions}/${report.totalQuestions} (${((report.linkedQuestions / Math.max(1, report.totalQuestions)) * 100).toFixed(1)}%)`);
  console.log(`Unmatched Question Slugs (unique):        ${report.unmatchedSlugs.length} (${report.unmatchedQuestionCount} questions)`);
  console.log(`Questions Missing skillSlug Field:        ${report.questionsWithoutSlugCount}`);
  console.log(`Skills With 0 Questions:                  ${report.skillsWithZeroQuestions.length}`);
  console.log(`Skills With < 2 Questions:                ${report.skillsUnderTwoQuestions.length}`);
  console.log(`Resources With Unmatched skillSlug:       ${report.resourceMissingSlugs.length}`);

  console.log('\n--- Per-Track Question & Difficulty Breakdown ---');
  for (const [track, count] of Object.entries(report.trackCounts)) {
    const td = report.trackDifficultyCounts[track];
    console.log(`  ${track.padEnd(12)}: ${String(count).padStart(3)} total | easy=${td.easy}, medium=${td.medium}, hard=${td.hard}, expert=${td.expert}`);
  }
  console.log('Global Difficulty:', report.globalDifficultyCounts, '| IRT Range:', report.irtRange);

  if (report.unmatchedSlugs.length > 0) {
    console.log('\n--- Missing Question skillSlugs (not in skillsData.js) ---');
    console.table(report.unmatchedSlugs.map((u) => ({
      skillSlug: u.slug,
      questions: u.count,
      tracks: u.tracks.join(', ')
    })));
  }

  if (report.skillsWithZeroQuestions.length > 0) {
    console.log('\n--- Skills With Zero Questions ---');
    for (const s of report.skillsWithZeroQuestions) {
      console.log(`  - ${s}`);
    }
  }

  if (report.skillsUnderTwoQuestions.length > 0 && report.skillsUnderTwoQuestions.length !== report.skillsWithZeroQuestions.length) {
    console.log('\n--- Skills With Exactly 1 Question (< 2 target) ---');
    for (const s of report.skillsUnderTwoQuestions.filter((x) => x.count === 1)) {
      console.log(`  - ${s.slug} (1 question)`);
    }
  }

  if (report.resourceMissingSlugs.length > 0) {
    console.log('\n--- Resource Missing skillSlugs ---');
    console.table(report.resourceMissingSlugs);
  }

  const hasIssues = report.unmatchedSlugs.length > 0 || report.questionsWithoutSlugCount > 0;
  process.exit(hasIssues ? 1 : 0);
}
