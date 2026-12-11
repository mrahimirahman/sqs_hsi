/**
 * Notification module: Web Push subscriptions per visit and the delivery log (docs/spec/07). Delivery runs in the
 * notification-worker, which reads subscriptions and reports outcomes through the integration API, so the VAPID
 * private key and the push-service traffic stay outside qms-core.
 */
@org.springframework.modulith.ApplicationModule(displayName = "notification")
package my.gov.moh.hqs.core.notification;
