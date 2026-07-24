// Small singleton so controllers can emit socket events without
// needing to import index.js (which would cause a circular require).

let ioInstance = null;

function initSocket(io) {
  ioInstance = io;

  io.on("connection", (socket) => {
    // Client tells us which project board(s) it's viewing, so we can
    // broadcast task/comment updates only to people looking at that board.
    socket.on("join_project", (projectId) => {
      socket.join(`project:${projectId}`);
    });
    socket.on("leave_project", (projectId) => {
      socket.leave(`project:${projectId}`);
    });

    // Personal room for direct notifications (assigned to you, commented on your task, etc.)
    socket.on("join_user", (userId) => {
      socket.join(`user:${userId}`);
    });
  });
}

function emitToProject(projectId, event, payload) {
  if (ioInstance) ioInstance.to(`project:${projectId}`).emit(event, payload);
}

function emitToUser(userId, event, payload) {
  if (ioInstance) ioInstance.to(`user:${userId}`).emit(event, payload);
}

module.exports = { initSocket, emitToProject, emitToUser };
