import React, {
  useState,
  useContext,
  useRef,
  useEffect,
} from "react";

import {
  MdClose,
  MdReply,
  MdSend,
  MdAttachFile,
  MdPhotoLibrary,
  MdInsertDriveFile,
  MdPhotoCamera,
  MdLocationOn,
  MdContacts,
  MdPoll,
} from "react-icons/md";

import API from "../utils/axios";
import socket from "../utils/socket";

import { AuthContext } from "../context/AuthContext";

import "./MessageInput.css";

export default function MessageInput({
  selectedUser,
  onMessageSent,
  replyMessage,
  setReplyMessage,
}) {
  const { user } = useContext(AuthContext);

  const [text, setText] = useState("");

  const [showAttachments, setShowAttachments] =
    useState(false);

  const attachmentRef = useRef(null);

  const typingTimeoutRef = useRef(null);

  /* ================= ATTACHMENT OPTIONS ================= */

  const attachmentOptions = [
    {
      label: "Gallery",
      icon: MdPhotoLibrary,
      className: "gallery",
    },
    {
      label: "Documents",
      icon: MdInsertDriveFile,
      className: "documents",
    },
    {
      label: "Camera",
      icon: MdPhotoCamera,
      className: "camera",
    },
    {
      label: "Location",
      icon: MdLocationOn,
      className: "location",
    },
    {
      label: "Contacts",
      icon: MdContacts,
      className: "contacts",
    },
    {
      label: "Poll",
      icon: MdPoll,
      className: "poll",
    },
  ];

  /* ================= CLOSE OUTSIDE ================= */

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        attachmentRef.current &&
        !attachmentRef.current.contains(
          event.target
        )
      ) {
        setShowAttachments(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setShowAttachments(false);
      }
    };

    document.addEventListener(
      "mousedown",
      handleOutsideClick
    );

    document.addEventListener(
      "touchstart",
      handleOutsideClick
    );

    document.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutsideClick
      );

      document.removeEventListener(
        "touchstart",
        handleOutsideClick
      );

      document.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, []);

  /* ================= SEND ================= */

  const handleSend = async () => {
    if (
      !text.trim() ||
      !selectedUser
    ) {
      return;
    }

    try {
      const { data } = await API.post(
        "/messages",
        {
          sender: user._id,
          receiver: selectedUser._id,
          text,
          replyTo: replyMessage?._id || null,
        }
      );

      onMessageSent?.(data);

      socket.emit("sendMessage", data);

      socket.emit("stopTyping", {
        sender: user._id,
        receiver: selectedUser._id,
      });

      clearTimeout(typingTimeoutRef.current);

      setText("");

      setReplyMessage(null);
    } catch (error) {
      console.error(
        "Failed to send message:",
        error
      );
    }
  };

  /* ================= TYPING ================= */

  const handleTyping = () => {
    if (!selectedUser) return;

    socket.emit("typing", {
      sender: user._id,
      receiver: selectedUser._id,
    });

    clearTimeout(typingTimeoutRef.current);

    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("stopTyping", {
        sender: user._id,
        receiver: selectedUser._id,
      });
    }, 8000);
  };

  /* ================= REPLY USER ================= */

  const replyUserName =
    String(replyMessage?.sender) ===
    String(user._id)
      ? "You"
      : selectedUser?.name;

  /* ================= RENDER ================= */

  return (
    <>
      {/* ================= REPLY BAR ================= */}

      {replyMessage && (
        <div className="reply-bar">
          <div className="reply-bar-left">
            <MdReply className="reply-icon" />

            <div>
              <div className="reply-title">
                {replyUserName}
              </div>

              <div className="reply-text">
                {replyMessage.text}
              </div>
            </div>
          </div>

          <button
            className="reply-close"
            onClick={() =>
              setReplyMessage(null)
            }
          >
            <MdClose />
          </button>
        </div>
      )}

      {/* ================= INPUT AREA ================= */}

      <div className="message-input">

        {/* ATTACHMENT BUTTON + POPUP */}

        <div
          className="attachment-container"
          ref={attachmentRef}
        >
          <button
            type="button"
            className={`attachment-trigger ${
              showAttachments ? "active" : ""
            }`}
            onClick={() =>
              setShowAttachments((prev) => !prev)
            }
            aria-label="Attachments"
            aria-expanded={showAttachments}
          >
            <MdAttachFile />
          </button>

          {/* ATTACHMENT POPUP */}

          {showAttachments && (
            <div className="attachment-popup">

              <div className="attachment-grid">

                {attachmentOptions.map((option) => {
                  const Icon = option.icon;

                  return (
                    <button
                      type="button"
                      key={option.label}
                      className="attachment-option"
                      onClick={() =>
                        setShowAttachments(false)
                      }
                    >
                      <span
                        className={`attachment-icon ${option.className}`}
                      >
                        <Icon />
                      </span>

                      <span className="attachment-label">
                        {option.label}
                      </span>
                    </button>
                  );
                })}

              </div>
            </div>
          )}
        </div>

        {/* MESSAGE INPUT */}

        <input
          type="text"
          placeholder="Type a message"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            handleTyping();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleSend();
            }
          }}
        />

        {/* SEND BUTTON */}

        <button
          type="button"
          className="message-send-button"
          onClick={handleSend}
        >
          <MdSend />
        </button>

      </div>
    </>
  );
}
