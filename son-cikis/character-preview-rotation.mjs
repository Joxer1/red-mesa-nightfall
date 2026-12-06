// Keep the front view still until the player deliberately drags the preview.
export function bindCharacterPreviewRotation(canvas, setYaw) {
  let yaw = 0, pointer = null, previousX = 0;
  function finish() {
    const id = pointer;
    pointer = null;
    canvas.style.cursor = 'grab';
    if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function reset() {
    finish();
    yaw = 0;
    setYaw(yaw);
  }
  canvas.addEventListener('pointerdown', event => {
    if (pointer !== null || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    pointer = event.pointerId;
    previousX = event.clientX;
    canvas.setPointerCapture(pointer);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    if (event.buttons === 0) { finish(); return; }
    const width = Math.max(1, canvas.getBoundingClientRect().width);
    yaw = (yaw + (event.clientX - previousX) / width * Math.PI * 2) % (Math.PI * 2);
    previousX = event.clientX;
    setYaw(yaw);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => { if (event.pointerId === pointer) finish(); });
  }
  canvas.addEventListener('preview-reset', reset);
  canvas.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') { reset(); return; }
    yaw += event.key === 'ArrowLeft' ? -Math.PI / 12 : Math.PI / 12;
    setYaw(yaw);
  });
  window.addEventListener('blur', finish);
  return {reset};
}
