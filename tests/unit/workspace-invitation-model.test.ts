import mongoose, { Schema } from "mongoose";
import { expect, test, vi } from "vitest";

test("development reload replaces the cached invitation schema", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const oldModel = mongoose.model(
    "WorkspaceInvitation",
    new Schema({ tokenHash: String }),
  );
  try {
    const { WorkspaceInvitation } =
      await import("@/models/workspace-invitation");
    expect(WorkspaceInvitation).not.toBe(oldModel);
    expect(WorkspaceInvitation.schema.path("pendingEmailTokens")).toBeDefined();
    expect(WorkspaceInvitation.schema.path("activeLinkVersion")).toBeDefined();
  } finally {
    mongoose.deleteModel("WorkspaceInvitation");
    vi.unstubAllEnvs();
  }
});
