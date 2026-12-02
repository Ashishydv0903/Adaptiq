/**
 * @file mediaStreamRegistry.js
 * Tracks active MediaStreams (webcam, mic) across the application
 * to guarantee that camera & microphone hardware devices (and their indicator LEDs)
 * are unconditionally stopped when leaving the interview or returning to dashboards.
 */

const activeMediaStreams = new Set();

/**
 * Register a MediaStream for tracking
 * @param {MediaStream} stream
 * @returns {MediaStream}
 */
export const registerMediaStream = (stream) => {
  if (!stream || !stream.getTracks) return stream;
  activeMediaStreams.add(stream);

  // Auto-remove when all tracks have ended
  try {
    const tracks = stream.getTracks();
    tracks.forEach((track) => {
      track.addEventListener('ended', () => {
        try {
          const allEnded = stream.getTracks().every((t) => t.readyState === 'ended');
          if (allEnded) {
            activeMediaStreams.delete(stream);
          }
        } catch (e) {}
      });
    });
  } catch (e) {}

  return stream;
};

/**
 * Unregister a MediaStream
 * @param {MediaStream} stream
 */
export const unregisterMediaStream = (stream) => {
  if (!stream) return;
  activeMediaStreams.delete(stream);
};

/**
 * Stop and release all active media streams in the application.
 * Ensures the hardware camera/mic sensors and indicator lights are completely turned off.
 */
export const stopAllMediaStreams = () => {
  activeMediaStreams.forEach((stream) => {
    try {
      if (stream && stream.getTracks) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch (e) {}
        });
      }
    } catch (e) {}
  });
  activeMediaStreams.clear();
};

export default {
  registerMediaStream,
  unregisterMediaStream,
  stopAllMediaStreams
};
