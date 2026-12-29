package model

import (
	"slices"
	"strings"
	"time"
)

const (
	RoleOwner       = "owner"
	RoleAdmin       = "admin"
	RoleModerator   = "moderator"
	RoleContributor = "contributor"
	RoleUser        = "user"
)

const (
	UploadQuotaUnlimited int64 = -1
	UploadQuotaDisabled  int64 = 0
	GiB                        = int64(1 << 30)
)

var ValidRoles = []string{RoleOwner, RoleAdmin, RoleModerator, RoleContributor, RoleUser}

func NormalizeRole(role string) string {
	return strings.ToLower(strings.TrimSpace(role))
}

func IsValidRole(role string) bool {
	return slices.Contains(ValidRoles, NormalizeRole(role))
}

func IsAdminRole(role string) bool {
	r := NormalizeRole(role)
	return r == RoleOwner || r == RoleAdmin
}

func DefaultUploadQuotaBytes(role string) int64 {
	switch NormalizeRole(role) {
	case RoleOwner, RoleAdmin:
		return UploadQuotaUnlimited
	case RoleModerator:
		return 500 * GiB
	case RoleContributor:
		return 50 * GiB
	default:
		return UploadQuotaDisabled
	}
}

func (u User) EffectiveRole() string {
	if IsValidRole(u.Role) {
		return NormalizeRole(u.Role)
	}
	if u.IsAdmin {
		return RoleAdmin
	}
	return RoleUser
}

func (u User) EffectiveUploadQuotaBytes() int64 {
	if u.UploadQuotaBytes != nil {
		return *u.UploadQuotaBytes
	}
	return DefaultUploadQuotaBytes(u.EffectiveRole())
}

func (u User) IsOwner() bool {
	return u.EffectiveRole() == RoleOwner
}

type UserSession struct {
	ID         string     `json:"id"`
	UserID     string     `json:"userId"`
	UserName   string     `json:"userName,omitempty"`
	Label      string     `json:"label"`
	IP         string     `json:"ip"`
	AuthMethod string     `json:"authMethod"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastSeenAt time.Time  `json:"lastSeenAt"`
	ExpiresAt  time.Time  `json:"expiresAt"`
	RevokedAt  *time.Time `json:"revokedAt,omitempty"`
	Current    bool       `json:"current,omitempty"`
}

type AuditEvent struct {
	ID            string    `json:"id"`
	ActorID       string    `json:"actorId"`
	ActorUsername string    `json:"actorUsername"`
	Action        string    `json:"action"`
	TargetType    string    `json:"targetType"`
	TargetID      string    `json:"targetId"`
	Details       string    `json:"details"`
	IP            string    `json:"ip"`
	CreatedAt     time.Time `json:"createdAt"`
}

type AuthSettings struct {
	RegistrationPaused           bool `json:"registrationPaused"`
	GoogleRegistrationConfigured bool `json:"googleRegistrationConfigured"`
	AppleRegistrationConfigured  bool `json:"appleRegistrationConfigured"`
	EmailRegistrationConfigured  bool `json:"emailRegistrationConfigured"`
	EmailRegistrationEnabled     bool `json:"emailRegistrationEnabled"`
	GoogleConfigured             bool `json:"googleConfigured"`
	GoogleEnabled                bool `json:"googleEnabled"`
	AppleConfigured              bool `json:"appleConfigured"`
	AppleEnabled                 bool `json:"appleEnabled"`
	RequirePrivileged2FA         bool `json:"requirePrivileged2FA"`
	MaxSessionsPerUser           int  `json:"maxSessionsPerUser"`
	BotProtectionEnabled         bool `json:"botProtectionEnabled"`
}

type LibraryHealth struct {
	ID         int    `json:"id"`
	Name       string `json:"name"`
	Path       string `json:"path"`
	Status     string `json:"status"`
	EntryCount int    `json:"entryCount"`
	Error      string `json:"error,omitempty"`
}

type DiskUsage struct {
	Path      string `json:"path"`
	Total     uint64 `json:"totalBytes"`
	Free      uint64 `json:"freeBytes"`
	Available uint64 `json:"availableBytes"`
}

type AdminOverview struct {
	UsersByRole       map[string]int  `json:"usersByRole"`
	TotalUsers        int             `json:"totalUsers"`
	PrivilegedUsers   int             `json:"privilegedUsers"`
	PrivilegedWith2FA int             `json:"privilegedWith2FA"`
	ActiveSessions    int             `json:"activeSessions"`
	AuditEvents       int64           `json:"auditEvents"`
	Songs             int64           `json:"songs"`
	Albums            int64           `json:"albums"`
	Artists           int64           `json:"artists"`
	MissingSongs      int64           `json:"missingSongs"`
	Libraries         []LibraryHealth `json:"libraries"`
	Auth              AuthSettings    `json:"auth"`
	GoVersion         string          `json:"goVersion"`
	UptimeSeconds     int64           `json:"uptimeSeconds"`
	Goroutines        int             `json:"goroutines"`
	MemoryAllocBytes  uint64          `json:"memoryAllocBytes"`
	MemorySysBytes    uint64          `json:"memorySysBytes"`
	DiskData          *DiskUsage      `json:"diskData,omitempty"`
}
