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

export const fixedInputEditors = createFixedInputOwnerEditors({
  extensionId: extensionConfig.id, repository: 'turbowarp-camera-calibration', schemas,
  projectChoice: (_opcode, _argument, value) => value.trim(), validate
}).options();
