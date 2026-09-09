import React, {
  useState,
} from "react";

import API from "../../utils/axios";

import "./RemoveContact.css";

export default function RemoveContact({
  user,
  selectedUser,
  onClose,
  onContactRemoved,
}) {
  const [removing, setRemoving] =
    useState(false);

  const [message, setMessage] =
    useState("");

  /* ================= MESSAGE ================= */

  const showMessage = (text) => {
    setMessage(text);

    setTimeout(() => {
      setMessage("");
    }, 2500);
  };

  /* ================= REMOVE CONTACT ================= */

  const handleRemove = async () => {
    if (
      !user?._id ||
      !selectedUser?._id ||
      removing
    ) {
      return;
    }

    try {
      setRemoving(true);

      await API.delete("/contacts", {
        data: {
          userId: user._id,
          contactId: selectedUser._id,
        },
      });

      /*
       * Tell ChatHeader that the contact was
       * successfully removed.
       */
      if (onContactRemoved) {
        onContactRemoved();
      }

      /*
       * Close the popup after successful removal.
       */
      onClose();

    } catch (error) {
      console.error(
        "Remove Contact Error:",
        error
      );

      showMessage(
        error.response?.data?.message ||
          "Failed to remove contact"
      );

      setRemoving(false);
    }
  };

  return (
    <div
      className="remove-contact-overlay"
      onClick={(e) => {
        /*
         * Close only when clicking the dark
         * background, not the popup itself.
         */
        if (
          e.target === e.currentTarget &&
          !removing
        ) {
          onClose();
        }
      }}
    >
      <div className="remove-contact-popup">

        <h4>
          Remove contact?
        </h4>

        <p>
          This will remove this person from
          your contacts. Your chat and
          messages will not be deleted.
        </p>

        <div className="remove-contact-actions">

          <button
            type="button"
            className="remove-contact-cancel"
            onClick={onClose}
            disabled={removing}
          >
            Cancel
          </button>

          <button
            type="button"
            className="remove-contact-confirm"
            onClick={handleRemove}
            disabled={removing}
          >
            {removing ? (
              <span className="remove-contact-spinner" />
            ) : (
              "Remove"
            )}
          </button>

        </div>

      </div>

      {message && (
        <div className="remove-contact-message">
          {message}
        </div>
      )}
    </div>
  );
}
