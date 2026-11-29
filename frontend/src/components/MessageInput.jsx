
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
  MdDelete,
  MdImage,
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

  const [selectedImages, setSelectedImages] =
    useState([]);

  const [caption, setCaption] = useState("");

  const [showImagePreview, setShowImagePreview] =
    useState(false);

  const [uploadingImages, setUploadingImages] =
    useState(false);

  const attachmentRef = useRef(null);
  const imageInputRef = useRef(null);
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
        !attachmentRef.current.contains(event.target)
      ) {
        setShowAttachments(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setShowAttachments(false);

        if (!uploadingImages) {
          setShowImagePreview(false);
        }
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
  }, [uploadingImages]);

  /* ================= IMAGE PREVIEW URL CLEANUP ================= */

  useEffect(() => {
    return () => {
      selectedImages.forEach((image) => {
        URL.revokeObjectURL(image.previewUrl);
      });
    };
  }, [selectedImages]);

  /* ================= SELECT IMAGES ================= */

  const handleImageSelection = (event) => {
    const files = Array.from(event.target.files || []);

    // Allow selecting the same image again later.
    event.target.value = "";

    if (!files.length) return;

    const remainingSlots = 10 - selectedImages.length;

    if (remainingSlots <= 0) {
      alert("You can select a maximum of 10 images.");
      return;
    }

    const validImages = [];

    for (const file of files) {
      if (
        ![
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/gif",
        ].includes(file.type)
      ) {
        alert(`${file.name} is not a supported image.`);
        continue;
      }

      if (file.size > 10 * 1024 * 1024) {
        alert(`${file.name} exceeds the 10 MB limit.`);
        continue;
      }

      validImages.push(file);
    }

    if (!validImages.length) return;

    const availableImages = validImages.slice(
      0,
      remainingSlots
    );

    if (validImages.length > remainingSlots) {
      alert("Only 10 images can be selected at once.");
    }

    const newImages = availableImages.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setSelectedImages((prev) => [
      ...prev,
      ...newImages,
    ]);

    setShowImagePreview(true);
    setShowAttachments(false);
  };

  /* ================= REMOVE SELECTED IMAGE ================= */

  const removeSelectedImage = (index) => {
    setSelectedImages((prev) =>
      prev.filter((_, i) => i !== index)
    );
  };

  /* ================= CLOSE IMAGE PREVIEW ================= */

  const closeImagePreview = () => {
    if (uploadingImages) return;

    setShowImagePreview(false);
    setSelectedImages([]);
    setCaption("");
  };

  /* ================= SEND IMAGES ================= */

  const handleSendImages = async () => {
    if (
      !selectedImages.length ||
      !selectedUser ||
      uploadingImages
    ) {
      return;
    }

    try {
      setUploadingImages(true);

      const formData = new FormData();

      formData.append("sender", user._id);
      formData.append("receiver", selectedUser._id);
      formData.append("caption", caption);

      if (replyMessage?._id) {
        formData.append("replyTo", replyMessage._id);
      }

      selectedImages.forEach((image) => {
        formData.append("images", image.file);
      });

      const { data } = await API.post(
        "/messages/images",
        formData
      );

      // Add each returned image message to the current chat
      // and synchronize it through the existing socket flow.
      data.forEach((message) => {
        onMessageSent?.(message);

        socket.emit("sendMessage", message);
      });

      socket.emit("stopTyping", {
        sender: user._id,
        receiver: selectedUser._id,
      });

      clearTimeout(typingTimeoutRef.current);

      setSelectedImages([]);
      setCaption("");
      setShowImagePreview(false);
      setReplyMessage(null);
    } catch (error) {
      console.error(
        "Failed to send images:",
        error
      );

      alert(
        error.response?.data?.message ||
        "Failed to upload images. Please try again."
      );
    } finally {
      setUploadingImages(false);
    }
  };

  /* ================= SEND TEXT MESSAGE ================= */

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
    String(replyMessage?.sender) === String(user._id)
      ? "You"
      : selectedUser?.name;

  /* ================= RENDER ================= */

  return (
    <>
      {/* ================= IMAGE PREVIEW ================= */}

      {showImagePreview && (
        <div className="image-preview-backdrop">
          <div className="image-preview-modal">

            <div className="image-preview-header">
              <div>
                <h3>Send images</h3>

                <span>
                  {selectedImages.length} of 10 selected
                </span>
              </div>

              <button
                type="button"
                className="image-preview-close"
                onClick={closeImagePreview}
                disabled={uploadingImages}
              >
                <MdClose />
              </button>
            </div>

            <div className="image-preview-grid">
              {selectedImages.map((image, index) => (
                <div
                  className="image-preview-item"
                  key={`${image.file.name}-${index}`}
                >
                  <img
                    src={image.previewUrl}
                    alt={`Selected image ${index + 1}`}
                  />

                  <button
                    type="button"
                    className="remove-preview-image"
                    onClick={() =>
                      removeSelectedImage(index)
                    }
                    disabled={uploadingImages}
                    aria-label="Remove image"
                  >
                    <MdClose />
                  </button>
                </div>
              ))}
            </div>

            <div className="image-preview-caption">
              <input
                type="text"
                placeholder="Add a caption (optional)"
                value={caption}
                onChange={(e) =>
                  setCaption(e.target.value)
                }
                maxLength={4000}
                disabled={uploadingImages}
              />

              <span>
                {caption.length}/4000
              </span>
            </div>

            <div className="image-preview-footer">
              <button
                type="button"
                className="image-preview-cancel"
                onClick={closeImagePreview}
                disabled={uploadingImages}
              >
                Cancel
              </button>

              <button
                type="button"
                className="image-preview-send"
                onClick={handleSendImages}
                disabled={
                  uploadingImages ||
                  selectedImages.length === 0
                }
              >
                {uploadingImages
                  ? "Uploading..."
                  : "Send"}

                {!uploadingImages && <MdSend />}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ================= REPLY BAR ================= */}

      {replyMessage && (
        <div className="reply-bar">
          <div className="reply-bar-left">
            <MdReply className="reply-icon" />

            <div>
              <div className="reply-title">
                {replyUserName}
              </div>

              <div
  className={`reply-text ${
    replyMessage.mediaType === "image"
      ? "reply-image-text"
      : ""
  }`}
>
  {replyMessage.mediaType === "image" ? (
    <>
      {replyMessage.mediaUrl ? (
        <img
          src={replyMessage.mediaUrl}
          alt="Reply thumbnail"
          className="reply-bar-thumbnail"
        />
      ) : (
        <MdImage className="reply-bar-image-icon" />
      )}

      <span>
        {replyMessage.text?.trim() || "Photo"}
      </span>
    </>
  ) : (
    replyMessage.text
  )}
</div>
            </div>
          </div>

          <button
            className="reply-close"
            onClick={() => setReplyMessage(null)}
          >
            <MdClose />
          </button>
        </div>
      )}

      {/* ================= INPUT AREA ================= */}

      <div className="message-input">

        {/* HIDDEN IMAGE INPUT */}

        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          hidden
          onChange={handleImageSelection}
        />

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
                      onClick={() => {
                        setShowAttachments(false);

                        if (option.label === "Gallery") {
                          imageInputRef.current?.click();
                        }
                      }}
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

