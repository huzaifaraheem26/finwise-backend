const Goal = require('../models/Goal');
const { asyncHandler, ApiError } = require('../middleware/error');
const { emitToUser } = require('../services/socketService');

/** GET /api/goals */
exports.list = asyncHandler(async (req, res) => {
  const goals = await Goal.find({ userId: req.user.uid }).sort({ createdAt: 1 });
  res.json({ success: true, data: goals.map((g) => g.toClient()) });
});

/** POST /api/goals */
exports.create = asyncHandler(async (req, res) => {
  const { name, target, saved, icon, deadline } = req.body;
  if (!name || !name.trim()) throw new ApiError(400, 'name is required');
  if (!target || Number(target) <= 0) throw new ApiError(400, 'target must be a positive number');

  const savedAmt = Math.max(0, Number(saved) || 0);
  const targetAmt = Number(target);
  const completedAt = savedAmt >= targetAmt ? new Date() : null;

  const goal = await Goal.create({
    userId: req.user.uid,
    name: String(name).trim(),
    target: targetAmt,
    saved: savedAmt,
    icon: icon || 'savings',
    deadline: deadline ? new Date(deadline) : null,
    completedAt,
  });

  emitToUser(req.user.uid, 'goal:created', goal.toClient());
  res.status(201).json({ success: true, message: 'Goal created', data: goal.toClient() });
});

/** PUT /api/goals/:id */
exports.update = asyncHandler(async (req, res) => {
  const { name, target, saved, icon, deadline } = req.body;
  const patch = {};
  if (name !== undefined) patch.name = String(name).trim();
  if (target !== undefined) patch.target = Number(target);
  if (saved !== undefined) patch.saved = Math.max(0, Number(saved));
  if (icon !== undefined) patch.icon = icon;
  if (deadline !== undefined) patch.deadline = deadline ? new Date(deadline) : null;

  // Recompute completedAt based on final saved/target values.
  const existing = await Goal.findOne({ _id: req.params.id, userId: req.user.uid });
  if (!existing) throw new ApiError(404, 'Goal not found');

  const finalSaved = patch.saved !== undefined ? patch.saved : existing.saved;
  const finalTarget = patch.target !== undefined ? patch.target : existing.target;
  patch.completedAt = finalSaved >= finalTarget && finalTarget > 0 ? (existing.completedAt || new Date()) : null;

  const goal = await Goal.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.uid },
    patch,
    { new: true, runValidators: true }
  );

  emitToUser(req.user.uid, 'goal:updated', goal.toClient());
  res.json({ success: true, message: 'Goal updated', data: goal.toClient() });
});

/** DELETE /api/goals/:id */
exports.remove = asyncHandler(async (req, res) => {
  const goal = await Goal.findOneAndDelete({ _id: req.params.id, userId: req.user.uid });
  if (!goal) throw new ApiError(404, 'Goal not found');
  emitToUser(req.user.uid, 'goal:deleted', { id: req.params.id });
  res.json({ success: true, message: 'Goal deleted' });
});
