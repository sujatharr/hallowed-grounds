// Pure text for the 3D view: the accessible scene summary and the hover label wording.
// No three and no React imports.
import type { CheckResult, Design, Season } from '../api/types';
import type { SceneObject } from './sceneTypes';

function count(n: number, singular: string, plural: string = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

function words(value: string): string {
  return value.replace(/_/g, ' ');
}

/** One accessible text block describing the whole yard, so nothing is 3D-only. */
export function sceneSummaryFor(design: Design, checkResult: CheckResult | null, season: Season): string {
  const trees = design.trees ?? [];
  const windows = design.windows ?? [];
  const warnings = checkResult?.warnings ?? [];
  const parts: string[] = [];

  parts.push(`3D view of ${design.name}, shown for ${season}.`);
  parts.push(
    `It has ${count(design.beds.length, 'bed')}, ${count(design.structures.length, 'structure')}, ` +
      `${count(design.plantPlacements.length, 'plant')}, ${count(trees.length, 'tree')} and ` +
      `${count(windows.length, 'window')}. There ${warnings.length === 1 ? 'is' : 'are'} ${count(warnings.length, 'warning')}.`,
  );

  if (warnings.length > 0) parts.push(`Warnings: ${warnings.map((w) => w.message).join('; ')}.`);
  if (trees.length > 0) parts.push(`Trees: ${trees.map((t) => `${t.name} (${t.kind})`).join(', ')}.`);
  if (windows.length > 0) {
    parts.push(`Windows: ${windows.map((w) => `${w.name} (facing ${words(w.facing)})`).join(', ')}.`);
  }
  const roofs = design.structures.filter((s) => s.type === 'louvred_roof');
  if (roofs.length > 0) {
    parts.push(`Louvred roofs: ${roofs.map((r) => `${r.name} (${r.louvreState ?? 'open'})`).join(', ')}.`);
  }

  const kept: string[] = [
    ...design.beds.filter((b) => b.keep).map((b) => b.name),
    ...design.structures.filter((s) => s.keep).map((s) => s.name),
    ...design.plantPlacements
      .filter((p) => p.keep)
      .map((p) => checkResult?.plants?.[p.plantId]?.commonName ?? p.plantId),
    ...trees.filter((t) => t.keep).map((t) => t.name),
  ];
  if (kept.length > 0) parts.push(`Kept items: ${kept.join(', ')}.`);

  if (!checkResult?.sceneSun) parts.push('Sun position is unavailable.');

  return parts.join(' ');
}

/** Hover label text, one fact per line. Wording only; hit-testing lives in the Three layer. */
export function hoverLabelFor(object: SceneObject): string {
  const lines: string[] = [object.label.name];
  const h = object.dimensions.height;

  switch (object.kind) {
    case 'structure':
      lines.push(
        `${object.structureType ?? 'structure'}${h !== undefined ? `, ${h} m high` : ''}`,
      );
      break;
    case 'tree': {
      const spread = object.dimensions.diameter;
      lines.push(
        [
          object.treeKind,
          h !== undefined ? `${h} m high` : undefined,
          spread !== undefined ? `${spread} m wide` : undefined,
        ]
          .filter((x): x is string => x !== undefined)
          .join(', '),
      );
      break;
    }
    case 'window':
      if (object.facingWords) lines.push(`facing ${object.facingWords}`);
      break;
    case 'plant':
      lines.push(...(object.warningNotes ?? []));
      break;
    default:
      break;
  }

  if (object.keep) lines.push('keep');
  return lines.join('\n');
}
