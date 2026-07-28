const mongoose = require('mongoose');

const goalSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    target: { type: Number, required: true, min: 0 },
    saved: { type: Number, default: 0, min: 0 },
    icon: { type: String, default: 'savings' },
    deadline: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

goalSchema.methods.toClient = function () {
  return {
    id: this._id.toString(),
    name: this.name,
    target: this.target,
    saved: this.saved,
    icon: this.icon,
    deadline: this.deadline ? this.deadline.toISOString().slice(0, 10) : null,
    completedAt: this.completedAt ? this.completedAt.getTime() : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('Goal', goalSchema);
