import {createFixedInputOwnerEditors, fixedNumberAt} from '@kubohiroya/turbowarp-extension-data-editor';
import type {FixedBlockSnapshot} from '@kubohiroya/turbowarp-extension-data-editor';
import schemas from '../schemas/block-editor-fixed-inputs.schema.json' with {type: 'json'};
import {extensionConfig} from './config.js';
import {DICT_4X4_50} from './board/aruco.js';

/** The pairs `normalizeBoard` of calibration/controller.ts accepts. A reporter beside the edited input refuses the save. */
function validate(_opcode: string, argument: string, _candidate: unknown, snapshot: FixedBlockSnapshot): boolean {
  const at = (name: string) => fixedNumberAt(snapshot, name);
  if (argument === 'COLUMNS' || argument === 'ROWS') {
    const columns = at('COLUMNS');
    const rows = at('ROWS');
    return [columns, rows].every(count => Number.isInteger(count) && count >= 3 && count <= 20) &&
      Math.floor(((columns + 1) * (rows + 1)) / 2) <= DICT_4X4_50.length;
  }
  if (argument === 'MARKER_METERS' || argument === 'SQUARE_METERS') {
    const marker = at('MARKER_METERS');
    const square = at('SQUARE_METERS');
    return marker > 0 && square <= 1 && marker < square;
  }
  return true;
}

/** What the editing form calls each input, and the rules its schema cannot state. */
const inputTexts: Readonly<Record<string, Record<'ja' | 'en', {readonly label: string; readonly help?: string}>>> = {
  COLUMNS: {
    ja: {label: '列の内部コーナー数', help: 'マス目の数ではなく、内側の角の数です。(列+1)×(行+1)を101以下にします。'},
    en: {label: 'Inner corners per row', help: 'Count the inner corners, not the squares. (columns + 1) × (rows + 1) must be at most 101.'}
  },
  ROWS: {
    ja: {label: '行の内部コーナー数', help: 'マス目の数ではなく、内側の角の数です。(列+1)×(行+1)を101以下にします。'},
    en: {label: 'Inner corners per column', help: 'Count the inner corners, not the squares. (columns + 1) × (rows + 1) must be at most 101.'}
  },
  SQUARE_METERS: {
    ja: {label: 'マスの一辺（m）', help: 'マーカーの一辺より大きくします。'},
    en: {label: 'Square side (m)', help: 'Must be larger than the marker side.'}
  },
  MARKER_METERS: {
    ja: {label: 'マーカーの一辺（m）', help: 'マスの一辺より小さくします。'},
    en: {label: 'Marker side (m)', help: 'Must be smaller than the square side.'}
  },
  MAX_ERROR_PX: {
    ja: {label: '再投影誤差の上限（px）'},
    en: {label: 'Largest reprojection error (px)'}
  },
  SCALE_SOURCE: {
    ja: {label: 'マスの寸法の決め方', help: 'nominal は公称値、measured は定規で測った値です。'},
    en: {label: 'Source of the square size', help: 'nominal is the stated size; measured is one you measured.'}
  }
};

export const createFixedInputEditors = (japanese: boolean) => createFixedInputOwnerEditors({
  extensionId: extensionConfig.id, repository: 'turbowarp-camera-calibration', schemas,
  projectChoice: (_opcode, _argument, value) => value.trim(), validate,
  describe: (_opcode, argument) => inputTexts[argument]?.[japanese ? 'ja' : 'en']
}).options();
