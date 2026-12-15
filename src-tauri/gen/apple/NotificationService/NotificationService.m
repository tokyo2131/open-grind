#import <UserNotifications/UserNotifications.h>

typedef void (^OGContentHandler)(UNNotificationContent *);
void og_nse_did_receive(UNNotificationRequest *request, OGContentHandler contentHandler);

@interface OGNotificationCompletion : NSObject
- (instancetype)initWithHandler:(OGContentHandler)handler;
- (void)deliver:(UNNotificationContent *)content;
- (void)expire;
@end

@implementation OGNotificationCompletion {
    OGContentHandler _handler;
}

- (instancetype)initWithHandler:(OGContentHandler)handler {
    if ((self = [super init])) {
        _handler = [handler copy];
    }
    return self;
}

- (void)deliver:(UNNotificationContent *)content {
    OGContentHandler handler;
    @synchronized (self) {
        handler = _handler;
        _handler = nil;
    }
    if (handler) handler(content);
}

- (void)expire {
    // If we time out before classification, don't present the original payload.
    UNMutableNotificationContent *fallback = [UNMutableNotificationContent new];
    fallback.body = NSLocalizedString(@"New notification", nil);
    fallback.interruptionLevel = UNNotificationInterruptionLevelPassive;
    [self deliver:fallback];
}

@end

@interface NotificationService : UNNotificationServiceExtension
@end

@implementation NotificationService {
    OGNotificationCompletion *_pending;
}

- (void)didReceiveNotificationRequest:(UNNotificationRequest *)request withContentHandler:(OGContentHandler)contentHandler {
    OGNotificationCompletion *pending = [[OGNotificationCompletion alloc] initWithHandler:contentHandler];
    @synchronized (self) {
        _pending = pending;
    }
    og_nse_did_receive(request, ^(UNNotificationContent *content) {
        [pending deliver:content];
    });
}

- (void)serviceExtensionTimeWillExpire {
    OGNotificationCompletion *pending;
    @synchronized (self) {
        pending = _pending;
    }
    [pending expire];
}

@end
