// The queue of jobs for the geometry worker.

// One job at a time bounds WASM memory and prevents simultaneous photo decodes.
let worker,
  active,
  deadline,
  indicator,
  nextId = 0;
const queue = [];
const labels = {
  plan: "Building preview…",
  download: "Preparing download…",
  "fit-sample": "Building fit test…",
  "fit-test": "Building fit test…",
  heic: "Decoding photo…",
  capture: "Detecting outlines…",
  relief: "Tracing part…",
  layout: "Arranging cutouts…",
};
let notify = () => {};
export function onBusy(callback) {
  notify = callback;
}

// Answer the running job and start the next one.
function complete({ value, error }) {
  clearTimeout(deadline);
  clearTimeout(indicator);
  notify("");
  if (error) active.reject(Error(error));
  else active.resolve(value);
  active = null;
  start();
}
// Stop the worker by force. The next job starts a new one.
function reset(message) {
  worker?.terminate();
  worker = null;
  if (active) complete({ error: message });
}
// Pass a channel to leave jobs started elsewhere running.
export function cancelJob(channel) {
  if (active && (!channel || active.channel === channel))
    reset("Processing cancelled.");
  if (!channel) return;
  const i = queue.findIndex((q) => q.channel === channel);
  if (i >= 0) queue.splice(i, 1)[0].reject(Error("Processing cancelled."));
}
function start() {
  if (active || !queue.length) return;
  active = queue.shift();
  try {
    if (!worker) {
      const instance = new Worker(
        new URL("./engine/worker.js", import.meta.url),
        { type: "module" },
      );
      worker = instance;
      instance.onmessage = ({ data }) => {
        if (data.id === active?.id) complete(data);
      };
      instance.onerror = () => {
        if (worker === instance)
          reset("Unable to load the generator. Refresh and try again.");
      };
      instance.onmessageerror = () => {
        if (worker === instance) reset("Unable to read the result. Try again.");
      };
    }
    const { id, op, data } = active;
    // Thumbnails load quietly and the model picker reports its own progress.
    if (labels[op] && active.channel !== "thumbnail")
      indicator = setTimeout(() => notify(labels[op]), 600);
    deadline = setTimeout(
      () => reset("Processing timed out. Try a smaller design or photo."),
      60000,
    );
    worker.postMessage(
      { id, op, data },
      data.pixels ? [data.pixels.buffer] : [],
    );
  } catch (error) {
    reset(error.message);
  }
}
// Run a job in the worker. A newer job on the same `channel` replaces one that
// is still waiting, so quick edits don't pile up.
export function job(op, data, channel) {
  return new Promise((resolve, reject) => {
    if (channel) {
      const i = queue.findIndex((q) => q.channel === channel);
      if (i >= 0) queue.splice(i, 1)[0].reject(Error("Preview superseded."));
    }
    // Snapshot at click time. The editor may change while a different job runs.
    queue.push({
      id: ++nextId,
      op,
      data: structuredClone(data),
      channel,
      resolve,
      reject,
    });
    start();
  });
}
