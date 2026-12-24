import classNames from 'classnames'
import isObject from 'lodash/isObject'
import isPlainObject from 'lodash/isPlainObject'
import isNumber from 'lodash/isNumber'
import isString from 'lodash/isString'
import {
  type FormContextType,
  type GenericObjectType,
  type ObjectFieldTemplateProps,
  type ObjectFieldTemplatePropertyType,
  type RJSFSchema,
  type StrictRJSFSchema,
  type UiSchema,
  canExpand,
  descriptionId,
  getTemplate,
  getUiOptions,
  titleId,
} from '@rjsf/utils'
import { useContext } from 'react'
import { Col, ConfigProvider, Row } from 'antd'

const DESCRIPTION_COL_STYLE = {
  paddingBottom: '8px',
}

/** The `ObjectFieldTemplate` is the template to use to render all the inner properties of an object along with the
 * title and description if available. If the object is expandable, then an `AddButton` is also rendered after all
 * the properties.
 *
 * @param props - The `ObjectFieldTemplateProps` for this component
 */
export default function ObjectFieldTemplate<
  T = any,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = any,
>(props: ObjectFieldTemplateProps<T, S, F>) {
  const {
    description,
    disabled,
    formContext,
    formData,
    idSchema,
    onAddClick,
    properties,
    readonly,
    required,
    registry,
    schema,
    title,
    uiSchema,
  } = props
  // console.log("ObjectFieldTemplate---", props)

  const uiOptions = getUiOptions<T, S, F>(uiSchema)
  const TitleFieldTemplate = getTemplate<'TitleFieldTemplate', T, S, F>('TitleFieldTemplate', registry, uiOptions)
  const DescriptionFieldTemplate = getTemplate<'DescriptionFieldTemplate', T, S, F>(
    'DescriptionFieldTemplate',
    registry,
    uiOptions,
  )
  // Button templates are not overridden in the uiSchema
  const {
    ButtonTemplates: { AddButton },
  } = registry.templates
  const { colSpan = 24, labelAlign = 'right', rowGutter = 24 } = formContext as GenericObjectType

  const findSchema = (element: ObjectFieldTemplatePropertyType): S => (element.content.props as { schema: S }).schema

  const findSchemaType = (element: ObjectFieldTemplatePropertyType) => findSchema(element).type

  const findUiSchema = (element: ObjectFieldTemplatePropertyType): UiSchema<T, S, F> | undefined =>
    (element.content.props as { uiSchema?: UiSchema<T, S, F> }).uiSchema

  const findUiSchemaField = (element: ObjectFieldTemplatePropertyType) => getUiOptions(findUiSchema(element)).field

  const findUiSchemaWidget = (element: ObjectFieldTemplatePropertyType) => getUiOptions(findUiSchema(element)).widget

  const calculateColSpan = (element: ObjectFieldTemplatePropertyType) => {
    const type = findSchemaType(element)
    const field = findUiSchemaField(element)
    const widget = findUiSchemaWidget(element)

    const defaultColSpan =
      properties.length < 2 || // Single or no field in object.
      type === 'object' ||
      type === 'array' ||
      widget === 'textarea'
        ? 24
        : 12

    if (isObject(colSpan)) {
      const colSpanObj: GenericObjectType = colSpan
      if (isString(widget)) {
        return colSpanObj[widget]
      }
      if (isString(field)) {
        return colSpanObj[field]
      }
      if (isString(type)) {
        return colSpanObj[type]
      }
    }
    if (isNumber(colSpan)) {
      return colSpan
    }
    return defaultColSpan
  }

  const grid = uiSchema?.['ui:grid']
  const visibleFields = properties.filter((field) => !field.hidden)
  const remaining = new Map(visibleFields.map((field) => [field.name, field]))
  type GridColumn = { field: ObjectFieldTemplatePropertyType; span: number }
  const rows: GridColumn[][] = []
  if (Array.isArray(grid)) {
    for (const row of grid) {
      if (!isPlainObject(row)) continue
      const columns: GridColumn[] = []
      for (const [name, width] of Object.entries(row)) {
        const field = remaining.get(name)
        if (!field) continue
        remaining.delete(name)
        const span = typeof width === 'string' && width.trim() ? Number(width) : width
        columns.push({
          field,
          span:
            typeof span === 'number' && Number.isInteger(span) && span >= 0 && span <= 24
              ? span
              : calculateColSpan(field),
        })
      }
      if (columns.length) rows.push(columns)
    }
  }

  // 整个布局不可见时回退到默认布局，混合布局仅恢复零宽的必填字段。
  const useGrid = rows.some((row) => row.some(({ span }) => span !== 0))
  const defaultFields = useGrid ? Array.from(remaining.values()) : visibleFields

  const { getPrefixCls } = useContext(ConfigProvider.ConfigContext)
  const prefixCls = getPrefixCls('form')
  const labelClsBasic = `${prefixCls}-item-label`
  const labelColClassName = classNames(labelClsBasic, labelAlign === 'left' && `${labelClsBasic}-left`)

  return (
    <fieldset id={idSchema.$id}>
      <Row gutter={rowGutter}>
        {title && (
          <Col className={labelColClassName} span={24}>
            {/* eslint-disable-next-line react-hooks/static-components -- RJSF template from registry, not dynamically created */}
            <TitleFieldTemplate
              id={titleId<T>(idSchema)}
              title={title}
              required={required}
              schema={schema}
              uiSchema={uiSchema}
              registry={registry}
            />
          </Col>
        )}
        {description && (
          <Col span={24} style={DESCRIPTION_COL_STYLE}>
            {/* eslint-disable-next-line react-hooks/static-components -- RJSF template from registry, not dynamically created */}
            <DescriptionFieldTemplate
              id={descriptionId<T>(idSchema)}
              description={description}
              schema={schema}
              uiSchema={uiSchema}
              registry={registry}
            />
          </Col>
        )}
        {useGrid &&
          rows.map((row) => (
            <Col key={row[0].field.name} span={24}>
              <Row gutter={rowGutter}>
                {row.map(({ field, span }) => (
                  <Col
                    key={field.name}
                    span={span === 0 && schema.required?.includes(field.name) ? calculateColSpan(field) : span}
                  >
                    {field.content}
                  </Col>
                ))}
              </Row>
            </Col>
          ))}
        {defaultFields.map((field) => (
          <Col key={field.name} span={calculateColSpan(field)}>
            {field.content}
          </Col>
        ))}
      </Row>

      {canExpand(schema, uiSchema, formData) && (
        <Col span={24}>
          <Row gutter={rowGutter} justify="end">
            <Col flex="192px">
              <AddButton
                className="object-property-expand"
                disabled={disabled || readonly}
                onClick={onAddClick(schema)}
                uiSchema={uiSchema}
                registry={registry}
              />
            </Col>
          </Row>
        </Col>
      )}
    </fieldset>
  )
}
