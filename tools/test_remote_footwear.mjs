import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../son-cikis/index.html', import.meta.url), 'utf8');
const helper = source.match(/function hideOriginalRemoteFootwear\(avatar,bones\)\{[\s\S]*?\n\}(?=\nfunction createRemoteFootwear)/);
assert.ok(helper, 'Find the production footwear selector');
const hideFootwear = runInNewContext(`(${helper[0]})`);
const mesh = name => ({ name, isMesh: true, isSkinnedMesh: true, visible: true, geometry: {} });
const avatar = (...nodes) => ({ traverse: visit => nodes.forEach(visit) });

test('both shoes can be replaced without changing leg, cuff or foot bone data', () => {
  const untouched = ['upperLeg_L', 'lowerLeg_L', 'lowerLeg_R', 'pantCuff_R', 'mixamorigLeftFoot'].map(mesh);
  const shoes = ['foot_L', 'foot_R_1', 'toe_L', 'toe_R'].map(mesh);
  const geometry = [...untouched, ...shoes].map(node => node.geometry);
  const bone = { name: 'foot_L', visible: true, isBone: true };
  const feet = hideFootwear(avatar(...untouched, ...shoes, bone), { leftFoot: bone, rightFoot: {} });
  assert.deepEqual([...feet], ['leftFoot', 'rightFoot']);
  assert.ok(untouched.every(node => node.visible));
  assert.ok(shoes.every(node => !node.visible));
  assert.equal(bone.visible, true);
  [...untouched, ...shoes].forEach((node, i) => assert.equal(node.geometry, geometry[i]));
});

test('an unrecognized or unmapped foot retains its original visual', () => {
  const left = mesh('foot_L');
  const right = mesh('foot_R');
  const combined = mesh('BodyWithBoots');
  assert.deepEqual([...hideFootwear(avatar(left, right, combined), { leftFoot: {} })], ['leftFoot']);
  assert.equal(left.visible, false);
  assert.equal(right.visible, true);
  assert.equal(combined.visible, true);
  const toe = mesh('toe_R');
  assert.equal(hideFootwear(avatar(toe, combined), { rightFoot: {} }).size, 0);
  assert.equal(toe.visible, true);
});
