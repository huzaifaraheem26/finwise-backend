/**
 * socketService.js
 * ----------------
 * Thin wrapper around the Socket.io server instance so controllers can emit
 * real-time updates without importing the io object directly.
 *
 * Rooms: every authenticated socket joins a room named after its Firebase UID
 * (see socket/index.js). Emitting to that room reaches all of a user's open
 * devices/tabs — and no one else's.
 */

let ioRef = null;

/** Store the io instance once created in socket/index.js. */
function setIo(io) {
  ioRef = io;
}

/**
 * Emit an event to every socket belonging to a user.
 * Safe no-op if sockets aren't initialised yet.
 * @param {string} userId  Firebase UID (room name)
 * @param {string} event
 * @param {*} payload
 */
function emitToUser(userId, event, payload) {
  if (!ioRef || !userId) return;
  ioRef.to(String(userId)).emit(event, payload);
}

module.exports = { setIo, emitToUser };
