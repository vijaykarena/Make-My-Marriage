import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const id = { type: Schema.Types.ObjectId, required: true };
const subtask = new Schema({
  title: { type: String, required: true, maxlength: 160 },
  done: { type: Boolean, default: false },
  doneAt: Date,
  doneBy: Schema.Types.ObjectId,
});
const task = new Schema(
  {
    weddingId: id,
    createdBy: id,
    updatedBy: id,
    title: { type: String, required: true, maxlength: 160 },
    description: { type: String, maxlength: 2000 },
    eventId: Schema.Types.ObjectId,
    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH"],
      default: "MEDIUM",
    },
    dueAt: Date,
    status: {
      type: String,
      enum: ["AVAILABLE", "IN_PROGRESS", "COMPLETED"],
      default: "AVAILABLE",
    },
    claimedBy: { type: Schema.Types.ObjectId, default: null },
    claimedAt: { type: Date, default: null },
    ownerLabel: String,
    completedAt: { type: Date, default: null },
    completedBy: Schema.Types.ObjectId,
    subtasks: [subtask],
    templateKey: String,
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
task.index({ weddingId: 1, status: 1, dueAt: 1, _id: 1 });
task.index({ weddingId: 1, claimedBy: 1, status: 1 });
task.index({ weddingId: 1, eventId: 1 });
task.index(
  { weddingId: 1, templateKey: 1 },
  {
    unique: true,
    partialFilterExpression: { templateKey: { $type: "string" } },
  },
);
export type TaskRecord = InferSchemaType<typeof task>;
export const Task =
  (mongoose.models.Task as Model<TaskRecord>) || mongoose.model("Task", task);

const receipt = new Schema({
  _id: String,
  digest: String,
  weddingId: id,
  taskIds: [String],
  skippedCount: Number,
  expiresAt: { type: Date, expires: 0 },
});
export const TaskReceipt =
  (mongoose.models.TaskReceipt as Model<InferSchemaType<typeof receipt>>) ||
  mongoose.model("TaskReceipt", receipt);
