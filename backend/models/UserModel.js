
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
    },

    role: {
      type: String,
      enum: ["customer", "admin"],
      default: "customer",
    },

    // Password reset: SHA-256 hash of the emailed token (never the token
    // itself) and when it stops working
    resetPasswordTokenHash: {
      type: String,
    },

    resetPasswordExpires: {
      type: Date,
    },
  },
  {
    timestamps: true,
    // Never send the password hash or reset token, even if a whole user
    // document ends up in a response
    toJSON: {
      transform: (doc, ret) => {
        delete ret.password;
        delete ret.resetPasswordTokenHash;
        delete ret.resetPasswordExpires;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model("User", userSchema);
