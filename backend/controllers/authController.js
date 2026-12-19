
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/UserModel");
const sendEmail = require("../utils/sendEmail");
const {
  getAllowedOrigins,
  setAuthCookie,
  clearAuthCookie,
} = require("../utils/authCookie");

// Basic email format validation
const isValidEmail = (email) => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

// Field limits (bcrypt only uses the first 72 bytes of a password)
const NAME_MAX_LENGTH = 60;
const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;

// Password must be 8–72 characters with at least one letter and one number
const isValidPassword = (password) => {
  return (
    typeof password === "string" &&
    password.length >= PASSWORD_MIN_LENGTH &&
    password.length <= PASSWORD_MAX_LENGTH &&
    /\p{L}/u.test(password) &&
    /\d/.test(password)
  );
};

/*
 * REGISTER_HIDE_EXISTING_EMAILS (in .env): what /register says when the
 * email is already taken.
 *
 * - false (default): 409 "Email already in use".
 *   Clear for users and keeps auto-login after sign-up, but anyone can
 *   use the endpoint to check whether an email has a BookNest account.
 * - true: the same 202 response whether or not the email was taken, so
 *   the endpoint reveals nothing. The cost: no token is returned, so new
 *   users must log in after signing up, and someone who already has an
 *   account isn't told so. (The usual fix is to email the owner instead,
 *   which needs email sending; see the TODO in routes/authRoutes.js.)
 */
const hideExistingEmails = () =>
  process.env.REGISTER_HIDE_EXISTING_EMAILS === "true";

const GENERIC_REGISTER_MESSAGE =
  "If this email isn't already registered, your account has been created. Please log in.";

// Compared against when the email is unknown, so a login for a missing
// account takes as long as one with a wrong password.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("booknest-timing-check", 10);

// Same message for an unknown email and a wrong password, so the login
// form can't be used to find out which emails have accounts
const INVALID_LOGIN_MESSAGE = "Invalid email or password";

const PASSWORD_RULE_MESSAGE =
  "Password must be 8–72 characters and include letters and numbers";

// Generate a JWT token
const generateToken = (userId) => {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
};

// Response when the email already has an account
const sendEmailTaken = (res) => {
  if (hideExistingEmails()) {
    return res.status(202).json({
      message: GENERIC_REGISTER_MESSAGE,
    });
  }

  return res.status(409).json({
    message: "Email already in use",
    field: "email",
  });
};

// Register a new user
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};

    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    // Validate every field, so the form can show all problems at once
    const errors = [];

    if (!cleanName) {
      errors.push({ field: "name", message: "Please enter your name" });
    } else if (cleanName.length > NAME_MAX_LENGTH) {
      errors.push({
        field: "name",
        message: `Name must be ${NAME_MAX_LENGTH} characters or fewer`,
      });
    }

    if (
      !cleanEmail ||
      cleanEmail.length > EMAIL_MAX_LENGTH ||
      !isValidEmail(cleanEmail)
    ) {
      errors.push({
        field: "email",
        message: "Please enter a valid email address",
      });
    }

    if (!isValidPassword(password)) {
      errors.push({ field: "password", message: PASSWORD_RULE_MESSAGE });
    }

    if (errors.length > 0) {
      return res.status(400).json({
        message: errors[0].message,
        field: errors[0].field,
        errors,
      });
    }

    // Check whether the email already exists
    const existingUser = await User.findOne({
      email: cleanEmail,
    });

    // Hash the password (also when the email is taken, so both cases
    // take the same time)
    const hashedPassword = await bcrypt.hash(password, 10);

    if (existingUser) {
      return sendEmailTaken(res);
    }

    // Create the user
    const user = await User.create({
      name: cleanName,
      email: cleanEmail,
      password: hashedPassword,
    });

    if (hideExistingEmails()) {
      return res.status(202).json({
        message: GENERIC_REGISTER_MESSAGE,
      });
    }

    // Log the new user in with the session cookie
    setAuthCookie(res, generateToken(user._id));

    return res.status(201).json({
      message: "Registration successful.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

  } catch (error) {
    // Two sign-ups with the same email at the same moment
    if (error.code === 11000) {
      return sendEmailTaken(res);
    }

    return next(error);
  }
};

// Log in an existing user
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    // Check that email and password are valid text
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        message: "Please enter your email address",
        field: "email",
      });
    }

    if (typeof password !== "string" || !password) {
      return res.status(400).json({
        message: "Please enter your password",
        field: "password",
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    // Find the user by email
    const user = await User.findOne({
      email: cleanEmail,
    });

    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);

      return res.status(401).json({
        message: INVALID_LOGIN_MESSAGE,
      });
    }

    // Compare the entered password with the stored hash
    const isPasswordCorrect = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordCorrect) {
      return res.status(401).json({
        message: INVALID_LOGIN_MESSAGE,
      });
    }

    setAuthCookie(res, generateToken(user._id));

    return res.status(200).json({
      message: "Login successful.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

  } catch (error) {
    return next(error);
  }
};

// Password reset links work for 30 minutes
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

const FORGOT_PASSWORD_MESSAGE =
  "If an account exists for this email, we've sent a link to reset your password. It expires in 30 minutes.";

const INVALID_RESET_LINK_MESSAGE =
  "This reset link is invalid or has expired. Please request a new one.";

const hashResetToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

// Send a password reset link. Always gives the same response, so it
// can't be used to check which emails have accounts.
const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body || {};
    const cleanEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    if (
      !cleanEmail ||
      cleanEmail.length > EMAIL_MAX_LENGTH ||
      !isValidEmail(cleanEmail)
    ) {
      return res.status(400).json({
        message: "Please enter a valid email address",
        field: "email",
      });
    }

    const user = await User.findOne({ email: cleanEmail });

    if (user) {
      // Only the hash is stored; a new request replaces any older link
      const token = crypto.randomBytes(32).toString("hex");
      user.resetPasswordTokenHash = hashResetToken(token);
      user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
      await user.save();

      const frontendUrl = getAllowedOrigins()[0];
      const link = `${frontendUrl}/?reset-token=${token}`;

      // Not awaited: waiting for the mail server would make responses
      // for registered emails measurably slower
      sendEmail({
        to: user.email,
        subject: "Reset your BookNest password",
        text:
          `Hi ${user.name},\n\n` +
          `Use this link to choose a new BookNest password:\n${link}\n\n` +
          "The link works once and expires in 30 minutes. " +
          "If you didn't ask to reset your password, you can ignore this email.",
      }).catch((error) => {
        console.error("Could not send password reset email:", error);
      });
    }

    return res.status(200).json({ message: FORGOT_PASSWORD_MESSAGE });
  } catch (error) {
    return next(error);
  }
};

// Set a new password using an emailed reset token
const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body || {};

    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ message: INVALID_RESET_LINK_MESSAGE });
    }

    if (!isValidPassword(password)) {
      return res.status(400).json({
        message: PASSWORD_RULE_MESSAGE,
        field: "password",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Find and clear the token in one step, so each link works only once
    const user = await User.findOneAndUpdate(
      {
        resetPasswordTokenHash: hashResetToken(token),
        resetPasswordExpires: { $gt: new Date() },
      },
      {
        $set: { password: hashedPassword },
        $unset: { resetPasswordTokenHash: 1, resetPasswordExpires: 1 },
      }
    );

    if (!user) {
      return res.status(400).json({ message: INVALID_RESET_LINK_MESSAGE });
    }

    return res.status(200).json({
      message: "Your password has been reset. Please log in.",
    });
  } catch (error) {
    return next(error);
  }
};

// Who is logged in (from the session cookie); used by the frontend on load
const getCurrentUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("name email role");

    if (!user) {
      clearAuthCookie(res);
      return res.status(401).json({ message: "Not authorized. Please log in." });
    }

    return res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// Log out by clearing the session cookie
const logout = (req, res) => {
  clearAuthCookie(res);
  return res.status(200).json({ message: "You have logged out." });
};

module.exports = {
  register,
  login,
  logout,
  getCurrentUser,
  forgotPassword,
  resetPassword,
};
