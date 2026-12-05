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

const grounding = source.match(/function updateRemoteFootwearGrounding\(remote\)\{[\s\S]*?\n\}(?=\s*function buildRemoteAvatar)/);
assert.ok(grounding, 'Find the production footwear grounding helper');

function animatedSoles(offsets, seated = false) {
  const baseY = 0.03;
  const avatar = { position: { y: baseY }, updateWorldMatrix() {} };
  const floorY = 1.2;
  const group = { getWorldPosition: out => Object.assign(out, { y: floorY }) };
  const remote = {
    avatar, group, seated, footwearBaseY: baseY,
    footwear: offsets.map(offset => ({ sole: { bottom: () => floorY + avatar.position.y + offset } }))
  };
  const scratch = { root: {}, sole: { setFromObject: sole => ({ min: { y: sole.bottom() } }) } };
  const update = runInNewContext(`(${grounding[0]})`, { remoteFootGrounding: scratch });
  return { update, remote, avatar, baseY, floorY };
}

test('ground correction lifts one whole rig without pinning the swinging shoe', () => {
  const { update, remote, avatar, floorY } = animatedSoles([-0.08, 0.09]);
  for (let frame = 0; frame < 3; frame++) {
    update(remote);
    assert.ok(Math.abs(avatar.position.y - 0.08) < 1e-8, 'root correction must not accumulate');
    assert.ok(Math.abs(remote.footwear[0].sole.bottom() - floorY) < 1e-8);
    assert.ok(remote.footwear[1].sole.bottom() > floorY + 0.16);
  }
});

test('ground correction leaves native seated poses at their authored height', () => {
  const { update, remote, avatar, baseY } = animatedSoles([-0.19, -0.11], true);
  avatar.position.y = 0.17;
  update(remote);
  assert.equal(avatar.position.y, baseY);
});

test('crouch blends the shoe toward toe-down without modifying normal steps', () => {
  const match = source.match(/function crouchShoePitchOffset[\s\S]*?\n\}(?=\nfunction updateRemoteFootwearGrounding)/);
  assert.ok(match, 'Find the production crouch pitch solver');
  const offset = runInNewContext(`(${match[0]})`);
  assert.equal(offset(0.15, 0), 0);
  assert.equal(offset(0, 0.5), 0.24);
  assert.ok(Math.abs(-0.2 + offset(-0.2, 1) - 0.48) < 1e-8);
  assert.ok(Math.abs(0.8 + offset(0.8, 1) - 0.48) < 1e-8);
});
