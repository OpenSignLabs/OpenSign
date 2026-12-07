import React from "react";
import Loader from "../../primitives/Loader";
import { useTranslation } from "react-i18next";
import useOtpLockout from "../../hook/useOtpLockout";

function VerifyEmail(props) {
  const { t } = useTranslation();
  const otpLocked = useOtpLockout(props.email);
  return (
    <dialog
      open
      className={`op-modal op-modal-open ${
        props.isStandalone ? "fixed" : "absolute"
      } z-[1999]`}
    >
      <div className="md:w-[40%] w-[80%] op-modal-box p-0 overflow-y-auto hide-scrollbar text-sm relative">
        <h3 className="font-bold text-lg pt-[15px] px-[20px] text-base-content">
          {t("otp-verification")}
        </h3>
        {props.onClose && (
          <button
            type="button"
            aria-label={t("close")}
            className="absolute right-3 top-3 z-[2000] flex h-8 w-8 items-center justify-center rounded-full text-lg font-semibold text-base-content hover:bg-base-200"
            onClick={props.onClose}
          >
            <svg
              aria-hidden="true"
              focusable="false"
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        )}
        {otpLocked && (
          <p className="px-6 pt-3" role="alert">
            {t("otp-locked")}
          </p>
        )}
        {props.isVerifyModal ? (
          <form
            onSubmit={(e) => {
              props.handleVerifyEmail(e);
            }}
          >
            <div className="px-6 py-3 text-base-content">
              <label className="mb-2">{t("enter-otp")}</label>
              <input
                onInvalid={(e) =>
                  e.target.setCustomValidity(t("input-required"))
                }
                onInput={(e) => e.target.setCustomValidity("")}
                required
                type="tel"
                pattern="[0-9]{4}"
                className="w-full op-input op-input-bordered op-input-sm focus:outline-none hover:border-base-content text-xs mt-2"
                placeholder={t("otp-placeholder")}
                value={props.otp}
                onChange={(e) => props.setOtp(e.target.value)}
                disabled={props.otpLoader || otpLocked}
              />
            </div>
            <div className="px-6 mb-3">
              <button
                type="submit"
                className="op-btn op-btn-primary"
                disabled={props.otpLoader || otpLocked}
              >
                {t("verify")}
              </button>
              <button
                type="button"
                className="op-btn op-btn-secondary ml-2"
                onClick={(e) => props.handleResend(e)}
                disabled={props.otpLoader || otpLocked}
              >
                {t("resend")}
              </button>
            </div>
          </form>
        ) : props.otpLoader ? (
          <div className="h-[150px] flex items-center justify-center">
            <Loader />
          </div>
        ) : (
          <div className="px-6 py-3 text-base-content">
            {!otpLocked && <p className="mb-2 text-sm">{t("verify-email")}</p>}
            <div className="px-0 mt-3">
              <button
                className="op-btn op-btn-primary"
                type="submit"
                onClick={() => props.handleVerifyBtn()}
                disabled={otpLocked}
              >
                {t("send-otp")}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}

export default VerifyEmail;
