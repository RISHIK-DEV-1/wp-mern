import React, {
  useContext,
  useState,
  useEffect,
  useRef,
} from "react";

import {
  MdClose,
  MdAdd,
  MdSend,
  MdPoll,
} from "react-icons/md";

import API from "../../../utils/axios";
import socket from "../../../utils/socket";
import { AuthContext } from "../../../context/AuthContext";

import "./PollComposer.css";

export default function PollComposer({
  selectedUser,
  onMessageSent,
  onClose,
}) {
  const { user } = useContext(AuthContext);

  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [allowMultipleAnswers, setAllowMultipleAnswers] =
    useState(true);
  const [hideVoterNames, setHideVoterNames] = useState(false);
  const [endsAt, setEndsAt] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const historyActiveRef = useRef(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);

  // Keep the latest onClose callback without restarting history handling.
  onCloseRef.current = onClose;

  /* ================= MOBILE BACK NAVIGATION ================= */

  useEffect(() => {
    if (!window.matchMedia("(max-width: 700px)").matches) {
      return;
    }

    const currentState = window.history.state || {};

    // Preserve the current chat history entry.
    window.history.replaceState(
      {
        ...currentState,
        __pollComposerReturn: true,
      },
      ""
    );

    // Add a separate history entry for the poll composer.
    window.history.pushState(
      {
        ...currentState,
        __pollComposer: true,
      },
      ""
    );

    historyActiveRef.current = true;

    const handlePopState = (event) => {
      if (!historyActiveRef.current) return;

      historyActiveRef.current = false;
      closingRef.current = false;

      // Remove the temporary marker from the chat history entry.
      if (event.state?.__pollComposerReturn) {
        const {
          __pollComposerReturn,
          ...rest
        } = event.state;

        window.history.replaceState(rest, "");
      }

      onCloseRef.current?.();
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener(
        "popstate",
        handlePopState
      );
    };
  }, []);

  /* ================= CLOSE COMPOSER ================= */

  const handleClose = () => {
    if (historyActiveRef.current) {
      if (closingRef.current) return;

      closingRef.current = true;

      // Phone Back closes the composer, not the chat.
      window.history.back();
      return;
    }

    onCloseRef.current?.();
  };

  /* ================= ESCAPE KEY ================= */

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape" && !creating) {
        handleClose();
      }
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [creating]);

  /* ================= POLL OPTIONS ================= */

  const addOption = () => {
    if (options.length >= 12) return;

    setOptions((prev) => [...prev, ""]);
    setError("");
  };

  const updateOption = (index, value) => {
    setOptions((prev) =>
      prev.map((option, i) =>
        i === index ? value : option
      )
    );

    setError("");
  };

  const removeOption = (index) => {
    if (options.length <= 2) return;

    setOptions((prev) =>
      prev.filter((_, i) => i !== index)
    );

    setError("");
  };

  /* ================= CREATE POLL ================= */

  const handleCreatePoll = async () => {
    if (creating) return;

    if (!selectedUser?._id || !user?._id) {
      setError("Unable to identify the chat participants.");
      return;
    }

    const cleanQuestion = question.trim();

    if (!cleanQuestion) {
      setError("Please enter a poll question.");
      return;
    }

    const cleanOptions = options.map((option) =>
      option.trim()
    );

    if (cleanOptions.some((option) => !option)) {
      setError("Please fill in all poll options.");
      return;
    }

    if (cleanOptions.some((option) => option.length > 100)) {
      setError("Each option can contain at most 100 characters.");
      return;
    }

    const normalizedOptions = cleanOptions.map((option) =>
      option.toLowerCase()
    );

    if (
      new Set(normalizedOptions).size !== cleanOptions.length
    ) {
      setError("Poll options must be unique.");
      return;
    }

    let pollDeadline = null;

    if (endsAt) {
      const deadline = new Date(endsAt);

      if (
        Number.isNaN(deadline.getTime()) ||
        deadline.getTime() <= Date.now()
      ) {
        setError("Please select a future voting deadline.");
        return;
      }

      pollDeadline = deadline.toISOString();
    }

    try {
      setCreating(true);
      setError("");

      const { data } = await API.post("/messages/poll", {
        sender: user._id,
        receiver: selectedUser._id,
        question: cleanQuestion,
        options: cleanOptions,
        allowMultipleAnswers,
        hideVoterNames,
        endsAt: pollDeadline,
      });

      onMessageSent?.(data);

      socket.emit("sendMessage", data);

      socket.emit("stopTyping", {
        sender: user._id,
        receiver: selectedUser._id,
      });

      handleClose();
    } catch (error) {
      setError(
        error.response?.data?.message ||
          "Failed to create poll. Please try again."
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="poll-composer-backdrop"
      onClick={(event) => event.stopPropagation()}
    >
      <div
        className="poll-composer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-composer-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="poll-composer-header">
          <div className="poll-composer-title">
            <MdPoll />
            <h3 id="poll-composer-title">Create poll</h3>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={creating}
            aria-label="Close poll composer"
          >
            <MdClose />
          </button>
        </div>

        <div className="poll-composer-body">
          <label htmlFor="poll-question">
            Question
          </label>

          <textarea
            id="poll-question"
            placeholder="Ask a question"
            value={question}
            onChange={(event) => {
              setQuestion(event.target.value);
              setError("");
            }}
            maxLength={255}
            rows={2}
          />

          <div className="poll-character-count">
            {question.length}/255
          </div>

          <div className="poll-options-heading">
            <span>Options</span>
            <span>{options.length}/12</span>
          </div>

          <div className="poll-options-list">
            {options.map((option, index) => (
              <div
                className="poll-option-input"
                key={index}
              >
                <input
                  type="text"
                  placeholder={`Option ${index + 1}`}
                  value={option}
                  onChange={(event) =>
                    updateOption(index, event.target.value)
                  }
                  maxLength={100}
                />

                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeOption(index)}
                    aria-label={`Remove option ${index + 1}`}
                  >
                    <MdClose />
                  </button>
                )}
              </div>
            ))}
          </div>

          {options.length < 12 && (
            <button
              type="button"
              className="poll-add-option"
              onClick={addOption}
            >
              <MdAdd />
              Add option
            </button>
          )}

          <div className="poll-settings">
            <label>
              <input
                type="checkbox"
                checked={allowMultipleAnswers}
                onChange={(event) =>
                  setAllowMultipleAnswers(event.target.checked)
                }
              />
              Allow multiple answers
            </label>

            <label>
              <input
                type="checkbox"
                checked={hideVoterNames}
                onChange={(event) =>
                  setHideVoterNames(event.target.checked)
                }
              />
              Hide voter names
            </label>
          </div>

          <div className="poll-deadline">
            <label htmlFor="poll-deadline">
              Voting deadline (optional)
            </label>

            <input
              id="poll-deadline"
              type="datetime-local"
              value={endsAt}
              onChange={(event) => {
                setEndsAt(event.target.value);
                setError("");
              }}
            />

            {endsAt && (
              <button
                type="button"
                onClick={() => setEndsAt("")}
              >
                Remove deadline
              </button>
            )}
          </div>

          {error && (
            <div
              className="poll-form-error"
              role="alert"
            >
              {error}
            </div>
          )}
        </div>

        <div className="poll-composer-footer">
          <button
            type="button"
            className="poll-cancel-button"
            onClick={handleClose}
            disabled={creating}
          >
            Cancel
          </button>

          <button
            type="button"
            className="poll-send-button"
            onClick={handleCreatePoll}
            disabled={creating}
          >
            <MdSend />
            {creating ? "Creating..." : "Send poll"}
          </button>
        </div>
      </div>
    </div>
  );
}
