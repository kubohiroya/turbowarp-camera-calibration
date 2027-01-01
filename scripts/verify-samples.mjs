import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {URL} from 'node:url';

const root = new URL('../', import.meta.url);

test("green flag cannot request a camera and sample contains no audio blocks", async () => {
  const manifest = JSON.parse(await readFile(new URL("samples/manifest.json", root), "utf8"));
  const project = JSON.parse(await readFile(new URL(`samples/${manifest.samples[0].name}/project.json`, root), "utf8"));
  const stage = project.targets.find(target => target.isStage);
  for (const block of Object.values(stage.blocks)) {
    assert.doesNotMatch(block.opcode, /startSharedCamera|startRequestedSharedCamera|startCameraCalibration|showCameraPreview|waitForQr/);
  }
  for (const target of project.targets) {
    assert.equal(target.sounds.length, 0);
    for (const block of Object.values(target.blocks)) assert.doesNotMatch(block.opcode, /^(sound_|music_|text2speech_)|speak|Speech/);
  }
});
