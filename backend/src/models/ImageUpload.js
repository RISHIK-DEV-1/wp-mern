
import mongoose from "mongoose";

const imageUploadSchema = new mongoose.Schema(
  {
    clientUploadId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    status: {
      type: String,
      enum: ["uploading", "completed", "cancelled", "failed"],
      default: "uploading",
    },

    cloudinaryPublicIds: {
      type: [String],
      default: [],
    },

    messageIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Message",
      },
    ],
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("ImageUpload", imageUploadSchema);

