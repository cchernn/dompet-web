import apiClient from "@/lib/apiClient"
import { invalidateResource } from "@/lib/resourceCache"
import type { Attachment, AttachmentPatch, AttachmentSearchResult } from "@/api/types"
import type { ListParams, SearchParams } from "@/api/accounts"

export const listAttachments = ({ page = 1, pageSize = 25, includeInactive = false }: ListParams = {}) =>
    apiClient.get<Attachment[]>("/attachments", { page, page_size: pageSize, include_inactive: includeInactive || undefined })

// Filter-dropdown/listing source: up to 1000 rows in one call, same as
// tags/budgets, ordered by created_at desc (most recently uploaded first).
export const searchAttachments = ({ page = 1, pageSize = 25, q }: SearchParams = {}) =>
    apiClient.get<AttachmentSearchResult[]>("/attachments/search", { page, page_size: pageSize, q })

export const getAttachment = (attachmentId: string) => apiClient.get<Attachment>(`/attachments/${attachmentId}`)

interface CreateAttachmentRecordParams {
    filename: string
    contentType?: string
    sizeBytes?: number
    // Display label, separate from filename -- defaults to filename
    // server-side if omitted.
    name?: string
}

interface CreateAttachmentRecordResult {
    attachment: Attachment
    upload_url: string
}

// POST /attachments returns { attachment, upload_url } — the record is created
// before the file exists in S3, and the caller must PUT the file to upload_url
// (a presigned URL — no Authorization header) to finish the upload.
export const createAttachmentRecord = ({ filename, contentType, sizeBytes, name }: CreateAttachmentRecordParams) =>
    apiClient.post<CreateAttachmentRecordResult>("/attachments", {
        filename, content_type: contentType, size_bytes: sizeBytes, name,
    })

export const uploadAttachmentFile = (uploadUrl: string, file: File, contentType: string) =>
    apiClient.uploadToPresignedUrl(uploadUrl, file, contentType)

// Convenience wrapper for the full two-step flow used by the Attachments add page.
export const createAndUploadAttachment = async (file: File, name?: string): Promise<Attachment> => {
    const { data } = await createAttachmentRecord({
        filename: file.name,
        contentType: file.type,
        sizeBytes: file.size,
        name,
    })
    await uploadAttachmentFile(data.upload_url, file, file.type)
    invalidateResource("attachments")
    return data.attachment
}

// Renames the display name only — re-uploading a new file is a new Attachment, not an edit.
export const updateAttachment = (attachmentId: string, body: AttachmentPatch) =>
    apiClient.put<Attachment>(`/attachments/${attachmentId}`, body).then((result) => { invalidateResource("attachments"); return result })

// One-way soft delete (is_active=false) — no reactivate route exists.
export const deleteAttachment = (attachmentId: string) =>
    apiClient.delete<Attachment>(`/attachments/${attachmentId}`).then((result) => { invalidateResource("attachments"); return result })
