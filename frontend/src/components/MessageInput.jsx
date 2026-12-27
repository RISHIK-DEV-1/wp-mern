
import React, {
  useState,
  useContext,
  useRef,
  useEffect,
  useCallback,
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
  MdImage,
} from "react-icons/md";

import API from "../utils/axios";
import socket from "../utils/socket";
import { AuthContext } from "../context/AuthContext";
import "./MessageInput.css";

export default function MessageInput({
  selectedUser,
  onMessageSent,
  onOptimisticMessage,
  onUpdateMessage,
  onRemoveMessage,
  onRegisterUploadHandlers,
  replyMessage,
  setReplyMessage,
  onOpenPollComposer,
}) {
  const { user } = useContext(AuthContext);

  const [text, setText] = useState("");
  const [showAttachments, setShowAttachments] = useState(false);

  const [selectedImages, setSelectedImages] = useState([]);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [caption, setCaption] = useState("");
  const [showImagePreview, setShowImagePreview] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);

  const attachmentRef = useRef(null);
  const imageInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  // Active requests, pending retry data and local preview URLs.
  const uploadControllersRef = useRef(new Map());
  const uploadTasksRef = useRef(new Map());
  const localUrlsRef = useRef(new Set());
  /* ================= UPLOAD ID GENERATOR ================= */

const createClientUploadId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const attachmentOptions = [
    { label: "Gallery", icon: MdPhotoLibrary, className: "gallery" },
    { label: "Documents", icon: MdInsertDriveFile, className: "documents" },
    { label: "Camera", icon: MdPhotoCamera, className: "camera" },
    { label: "Location", icon: MdLocationOn, className: "location" },
    { label: "Contacts", icon: MdContacts, className: "contacts" },
    { label: "Poll", icon: MdPoll, className: "poll" },
  ];

  /* ================= LOCAL URL MANAGEMENT ================= */

  const revokeLocalUrl = useCallback((url) => {
    if (!url || !localUrlsRef.current.has(url)) return;

    URL.revokeObjectURL(url);
    localUrlsRef.current.delete(url);
  }, []);

  useEffect(() => {
    return () => {
      uploadControllersRef.current.forEach((controller) => {
        controller.abort();
      });

      localUrlsRef.current.forEach((url) => {
        URL.revokeObjectURL(url);
      });

      clearTimeout(typingTimeoutRef.current);
    };
  }, []);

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

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [uploadingImages]);

  /* ================= SELECT IMAGES ================= */

  const handleImageSelection = (event) => {
    const files = Array.from(event.target.files || []);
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

    const availableImages = validImages.slice(0, remainingSlots);

    if (validImages.length > remainingSlots) {
      alert("Only 10 images can be selected at once.");
    }

    const newImages = availableImages.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      localUrlsRef.current.add(previewUrl);

      return { file, previewUrl };
    });

    setSelectedImages((prev) => [...prev, ...newImages]);
    setShowImagePreview(true);
    setShowAttachments(false);
  };

  /* ================= REMOVE SELECTED IMAGE ================= */

  const removeSelectedImage = (index) => {
    setSelectedImages((prev) => {
      const imageToRemove = prev[index];

      if (imageToRemove) {
        revokeLocalUrl(imageToRemove.previewUrl);
      }

      const updated = prev.filter((_, i) => i !== index);

      setActiveImageIndex((current) => {
        if (updated.length === 0) return 0;
        if (index < current) return current - 1;
        if (current >= updated.length) return updated.length - 1;
        return current;
      });

      return updated;
    });
  };

  /* ================= CLOSE IMAGE PREVIEW ================= */

  const closeImagePreview = () => {
    if (uploadingImages) return;

    selectedImages.forEach((image) => {
      revokeLocalUrl(image.previewUrl);
    });

    setShowImagePreview(false);
    setSelectedImages([]);
    setActiveImageIndex(0);
    setCaption("");
  };

  /* ================= UPLOAD ONE IMAGE ================= */

  const uploadSingleImage = useCallback(
    async (task) => {
      const {
        optimisticId,
        file,
        previewUrl,
        groupId,
        groupIndex,
        groupCount,
        imageCaption,
        replyTo,
        sender,
        receiver,
        clientUploadId,
      } = task;

      // Prevent duplicate simultaneous uploads for the same image.
      if (uploadControllersRef.current.has(optimisticId)) return;

      const controller = new AbortController();
      uploadControllersRef.current.set(optimisticId, controller);

      onUpdateMessage?.(optimisticId, {
        uploadState: "uploading",
        uploadError: null,
      });

      try {
        const formData = new FormData();

        formData.append("sender", sender);
        formData.append("receiver", receiver);
        formData.append("clientUploadId", clientUploadId);
        formData.append("caption", imageCaption);
        formData.append("mediaGroupId", groupId);
        formData.append("mediaGroupIndex", String(groupIndex));
        formData.append("mediaGroupCount", String(groupCount));

        if (replyTo) {
          formData.append("replyTo", replyTo);
        }

        formData.append("images", file);

        const { data } = await API.post(
          "/messages/images",
          formData,
          {
            signal: controller.signal,
          }
        );

        // The backend currently returns an array from insertMany.
        const savedMessage = Array.isArray(data) ? data[0] : data;

        if (!savedMessage?._id) {
          throw new Error("The server did not return a saved image message.");
        }

        // If cancellation was requested while the response was in flight,
        // do not replace the cancelled optimistic message.
        if (controller.signal.aborted) return;

        onMessageSent?.(savedMessage, optimisticId);
        socket.emit("sendMessage", savedMessage);

        uploadTasksRef.current.delete(optimisticId);
        revokeLocalUrl(previewUrl);
      } catch (error) {
        if (
          error.code === "ERR_CANCELED" ||
          error.name === "CanceledError" ||
          controller.signal.aborted
        ) {
          return;
        }

        console.error("Image upload failed:", error);

        onUpdateMessage?.(optimisticId, {
          uploadState: "failed",
          uploadError:
            error.response?.data?.message ||
            error.message ||
            "Image upload failed",
        });
      } finally {
        if (
          uploadControllersRef.current.get(optimisticId) === controller
        ) {
          uploadControllersRef.current.delete(optimisticId);
        }
      }
    },
    [onMessageSent, onUpdateMessage, revokeLocalUrl]
  );

  
/* ================= CANCEL ONE IMAGE ================= */

const cancelSingleImage = useCallback(
  (messageId) => {
    const controller = uploadControllersRef.current.get(messageId);
    const task = uploadTasksRef.current.get(messageId);

    if (!controller || !task) return;

    // Request cancellation from the backend.
    // The backend will prevent saving or remove the image
    // if it has already been uploaded.
    API.post("/messages/images/cancel", {
      clientUploadId: task.clientUploadId,
      sender: task.sender,
      receiver: task.receiver,
    }).catch((error) => {
      console.error(
        "Server-side image cancellation failed:",
        error.response?.data?.message || error.message
      );
    });

    // Also abort the current frontend request.
    controller.abort();
    uploadControllersRef.current.delete(messageId);

    // Keep the optimistic image visible with its retry option.
    onUpdateMessage?.(messageId, {
      uploadState: "cancelled",
      uploadError: null,
    });
  },
  [onUpdateMessage]
);


  
/* ================= RETRY ONE IMAGE ================= */

const retrySingleImage = useCallback(
  (messageId) => {
    const task = uploadTasksRef.current.get(messageId);

    if (!task) {
      console.error("Retry data is unavailable for this image.");
      return;
    }

    // A retry must use a completely new upload ID.
    const retryTask = {
      ...task,
      clientUploadId: createClientUploadId(),
    };

    uploadTasksRef.current.set(messageId, retryTask);

    uploadSingleImage(retryTask);
  },
  [uploadSingleImage]
);


  /* ================= REGISTER UPLOAD HANDLERS ================= */

  useEffect(() => {
    onRegisterUploadHandlers?.({
      retry: retrySingleImage,
      cancel: cancelSingleImage,
    });

    return () => {
      onRegisterUploadHandlers?.(null);
    };
  }, [
    onRegisterUploadHandlers,
    retrySingleImage,
    cancelSingleImage,
  ]);

  /* ================= SEND IMAGE BATCH ================= */

  const handleSendImages = () => {
    if (
      !selectedImages.length ||
      !selectedUser ||
      !user?._id ||
      uploadingImages
    ) {
      return;
    }

    const imagesToSend = [...selectedImages];
    const imageCaption = caption.trim();
    const replyTo = replyMessage?._id || null;

    const groupId =
      globalThis.crypto?.randomUUID?.() ||
      `group-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const groupCount = imagesToSend.length;

    // Create all optimistic messages before starting network requests.
    const tasks = imagesToSend.map((image, index) => {
      const optimisticId =
        `optimistic-${Date.now()}-${index}-${Math.random()
          .toString(36)
          .slice(2)}`;

      const task = {
        optimisticId,
        clientUploadId: createClientUploadId(),
        file: image.file,
        previewUrl: image.previewUrl,
        groupId,
        groupIndex: index,
        groupCount,
        imageCaption: index === 0 ? imageCaption : "",
        replyTo,
        replyToMessage: replyMessage || null,
        sender: user._id,
        receiver: selectedUser._id,
      };

      uploadTasksRef.current.set(optimisticId, task);

      const optimisticMessage = {
        _id: optimisticId,
        sender: user._id,
        receiver: selectedUser._id,
        text: task.imageCaption,
        mediaType: "image",
        mediaUrl: image.previewUrl,
        localPreviewUrl: image.previewUrl,
        localFile: image.file,
        mediaGroupId: groupId,
        mediaGroupIndex: index,
        mediaGroupCount: groupCount,
        replyTo: task.replyToMessage,
        status: "sent",
        uploadState: "uploading",
        createdAt: new Date().toISOString(),
        starredBy: [],
        reactions: [],
      };

      onOptimisticMessage?.(optimisticMessage);

      return task;
    });

    // Close the preview immediately. Uploads continue in the background.
    setShowImagePreview(false);
    setSelectedImages([]);
    setActiveImageIndex(0);
    setCaption("");
    setReplyMessage(null);

    socket.emit("stopTyping", {
      sender: user._id,
      receiver: selectedUser._id,
    });

    clearTimeout(typingTimeoutRef.current);

    // Start each image independently.
    tasks.forEach((task) => {
      uploadSingleImage(task);
    });
  };

  /* ================= SEND TEXT MESSAGE ================= */

  const handleSend = async () => {
    if (!text.trim() || !selectedUser) return;

    try {
      const { data } = await API.post("/messages", {
        sender: user._id,
        receiver: selectedUser._id,
        text,
        replyTo: replyMessage?._id || null,
      });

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
      console.error("Failed to send message:", error);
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
  String(replyMessage?.sender) === String(user?._id)
    ? "You"
    : selectedUser?.name;

const isReplyImage =
  replyMessage?.mediaType === "image";
const isReplyPoll =
  replyMessage?.mediaType === "poll";	
const replyImageCount = Math.max(
  1,
  Number(replyMessage?.mediaGroupCount) || 1
);

const isMultipleReplyImages = replyImageCount > 1;

  /* ================= RENDER ================= */

  return (
    <>
      {/* ================= IMAGE PREVIEW ================= */}

      {showImagePreview && selectedImages.length > 0 && (
        <div className="image-preview-backdrop">
          <div className="image-preview-modal">
            <div className="image-preview-header">
              <div>
                <h3>Send images</h3>
                <span>{selectedImages.length} of 10 selected</span>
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

            <div className="image-preview-main">
              {selectedImages[activeImageIndex] && (
                <img
                  src={selectedImages[activeImageIndex].previewUrl}
                  alt="Selected image preview"
                />
              )}
            </div>

            <div className="image-preview-thumbnails">
              {selectedImages.map((image, index) => (
                <div
                  key={`${image.file.name}-${index}`}
                  className={`image-preview-thumb ${
                    activeImageIndex === index ? "active" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="image-preview-thumb-select"
                    onClick={() => setActiveImageIndex(index)}
                  >
                    <img
                      src={image.previewUrl}
                      alt={`Image ${index + 1}`}
                    />
                  </button>

                  <button
                    type="button"
                    className="remove-preview-image"
                    onClick={() => removeSelectedImage(index)}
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
                onChange={(e) => setCaption(e.target.value)}
                maxLength={4000}
              />

              <span>{caption.length}/4000</span>
            </div>

            <div className="image-preview-footer">
              <button
                type="button"
                className="image-preview-cancel"
                onClick={closeImagePreview}
              >
                Cancel
              </button>

              <button
                type="button"
                className="image-preview-send"
                onClick={handleSendImages}
                disabled={selectedImages.length === 0}
                aria-label="Send images"
              >
                <MdSend />
                <span className="image-send-count">
                  {selectedImages.length}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= REPLY BAR ================= */}

{replyMessage && (
  <div className="reply-bar-wrapper">
  <div className="reply-bar">
    <div className="reply-bar-left">
      <MdReply className="reply-icon" />

      <div className="reply-bar-content">
        <div className="reply-title">
          {replyUserName}
        </div>

<div
  className={`reply-text ${
    isReplyImage ? "reply-image-text" : ""
  }`}
>
  {isReplyImage ? (
    isMultipleReplyImages ? (
      <>
        <MdImage className="reply-bar-image-icon" />
        <span>{replyImageCount} Photos</span>
      </>
    ) : (
      <>
        <MdImage className="reply-bar-image-icon" />
        <span>
          {replyMessage.text?.trim() || "Photo"}
        </span>
      </>
    )
  ) : isReplyPoll ? (
    <>
      <MdPoll className="reply-bar-image-icon" />
      <span>
        {replyMessage.poll?.question || "Poll"}
      </span>
    </>
  ) : (
    replyMessage.text
  )}
</div>
      </div>
    </div>

    <div className="reply-bar-right">
      {isReplyImage &&
        !isMultipleReplyImages &&
        replyMessage.mediaUrl &&
        !replyMessage.deletedForEveryone && (
          <img
            src={replyMessage.mediaUrl}
            alt="Reply image"
            className="reply-bar-thumbnail"
          />
        )}

      <button
        type="button"
        className="reply-close"
        onClick={() => setReplyMessage(null)}
        aria-label="Cancel reply"
      >
        <MdClose />
      </button>
    </div>
  </div>
 </div>
)}

      {/* ================= INPUT AREA ================= */}

      <div className="message-input">
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          hidden
          onChange={handleImageSelection}
        />

        <div className="attachment-container" ref={attachmentRef}>
          <button
            type="button"
            className={`attachment-trigger ${
              showAttachments ? "active" : ""
            }`}
            onClick={() => setShowAttachments((prev) => !prev)}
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
    return;
  }

  if (option.label === "Poll") {
    onOpenPollComposer?.();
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

